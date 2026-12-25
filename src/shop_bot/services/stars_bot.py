"""The Stars bot: the separate bot that issues Stars invoices and receives their payments.

It can be replaced while the shop runs (admin panel → «💳 Оплата»). The token chosen there is kept
in the `settings` table and wins over STARS_BOT_TOKEN of the .env file at the next start.

An invoice is paid at the bot that issued it, so a replaced bot keeps listening until the last
invoice it issued has expired (plus a margin), then stops. Its token and that time are kept in
`settings` too, so a restart inside the window picks it up again. Both keys are left out of the
backup (services/backup.py)."""

import asyncio
import json
import logging
from collections.abc import Callable, Coroutine
from contextlib import suppress
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from aiogram import Bot, Dispatcher
from aiogram.client.default import DefaultBotProperties
from aiogram.exceptions import TelegramAPIError, TelegramUnauthorizedError
from aiogram.utils.token import TokenValidationError
from sqlalchemy.exc import SQLAlchemyError

from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now

logger = logging.getLogger(__name__)

SETTING = "stars_bot_token"
PREVIOUS = "stars_bot_previous"  # JSON: the replaced bots still listening, with their end time
POOL = "stars_bot_pool"  # JSON: the spare bots that take over in turn (services/stars_pool.py)
SINCE = "stars_bot_since"  # when the current bot began taking stars: its count starts there
# Added to the last invoice's end: a payment started in its last minute still reaches the old bot.
HANDOVER = timedelta(minutes=10)
HANDLERS_SECONDS = 20  # a stopped bot's updates already being handled are waited for this long
GIVE_UP_SECONDS = HANDLERS_SECONDS + 5  # and those that ignore their cancellation this long

Poller = Callable[[Bot], Coroutine[Any, Any, None]]
Maker = Callable[[str], Bot]


def real_bot(token: str) -> Bot:
    return Bot(token, default=DefaultBotProperties())


def bot_id(token: str) -> int:
    return int(token.partition(":")[0])


async def listen(dp: Dispatcher, bot: Bot) -> None:
    """Polls until cancelled. aiogram confirms an update to Telegram while its handler still runs, so
    a payment dropped then is never sent again. Cancelling `start_polling` waits for no handler and
    leaves its reader running, so it is asked to stop instead: it takes no more updates, gives the
    handlers HANDLERS_SECONDS, then closes the bot's session."""
    polling = asyncio.create_task(
        dp.start_polling(bot, handle_signals=False, tasks_shutdown_timeout=HANDLERS_SECONDS)
    )
    try:
        await asyncio.shield(polling)
    except asyncio.CancelledError:
        # `stop_polling` raises when the polling has just ended by itself: nothing to stop then
        stopped = asyncio.gather(dp.stop_polling(), polling, return_exceptions=True)
        await _outlast(stopped, GIVE_UP_SECONDS)
        polling.cancel()
        raise


async def _outlast(stopped: asyncio.Future, seconds: float) -> None:
    """Waits for `stopped`, at most `seconds`; being cancelled once more does not cut it short."""
    loop = asyncio.get_running_loop()
    until = loop.time() + seconds
    while not stopped.done() and (left := until - loop.time()) > 0:
        with suppress(asyncio.CancelledError):
            await asyncio.wait({stopped}, timeout=left)


@dataclass
class _Listener:
    bot_id: int
    task: asyncio.Task  # the bot's polling
    timer: asyncio.Task | None = None  # set once the bot is replaced: stops the polling later


class StarsBot:
    """Whoever holds the current Stars bot; `bot` is None while Stars are not set up."""

    def __init__(
        self, poll: Poller | None = None, bot: Bot | None = None, make: Maker = real_bot
    ) -> None:
        self._poll = poll  # runs the bot's updates until cancelled; None: nothing is listened to
        self._make = make
        self.bot = bot
        self._current: _Listener | None = None
        self._retired: dict[int, _Listener] = {}  # replaced bots, by bot id
        self.silent: set[int] = set()  # ids of the bots Telegram has not answered for yet

    @property
    def listening(self) -> bool:
        """False while the Stars bot takes no payments: it has not started yet, or its polling
        ended. True without a Stars bot: nothing is expected to listen."""
        if self.bot is None:
            return True
        ended = self._current is not None and self._current.task.done()
        return not ended and self.bot.id not in self.silent

    async def open(self, token: str, shop: Bot) -> Bot:
        """A bot for `token`, proven to exist and free to listen; a Notice says what is wrong."""
        try:
            bot = self._make(token)
        except TokenValidationError as error:
            raise Notice(
                "Это не похоже на токен бота: он выглядит как 123456:ABC… — его выдаёт @BotFather."
            ) from error
        try:
            await self._verify(bot, shop)
        except BaseException:
            await bot.session.close()
            raise
        return bot

    async def _verify(self, bot: Bot, shop: Bot) -> None:
        if bot.id == shop.id:
            raise Notice("Это основной бот магазина. Для оплаты звёздами нужен другой бот.")
        if self.bot is not None and bot.token == self.bot.token:
            raise Notice("Этот бот уже подключён для оплаты звёздами.")
        try:
            await bot.me()
            webhook = await bot.get_webhook_info()
        except TelegramUnauthorizedError as error:
            raise Notice("Telegram не принял этот токен: он неверный или уже отозван.") from error
        except TelegramAPIError as error:
            logger.warning("The new Stars bot could not be checked: %s", error)
            raise Notice("Не удалось проверить токен: Telegram не ответил.") from error
        if webhook.url:
            raise Notice(
                "У этого бота включён webhook: его уже слушает другая программа, и платежи "
                "до магазина не дойдут. Возьмите бота, которым больше ничего не пользуется."
            )

    async def attach(self, bot: Bot | None, keep_previous: timedelta = timedelta(0)) -> None:
        """Makes `bot` the Stars bot at once. The previous one stops listening after
        `keep_previous` (its open invoices can still be paid until then); the same bot under a
        new token is replaced right away, two listeners of one bot would fight over its updates.
        The new listener waits for the old one to finish, not the caller: that may be a payment's
        handler, one of those the old listener waits for."""
        previous = self._current
        self.bot = bot
        self._current = None
        if bot is not None:
            old = self._retired.get(bot.id)  # it returns: one listener is enough
            if previous is not None and previous.bot_id == bot.id:
                self._retire(previous, timedelta(0))
                old, previous = previous, None
            self._current = self._start(bot, after=old)
        if previous is not None:
            self._retire(previous, keep_previous)

    def hold(self, token: str, keep: timedelta) -> None:
        """Listens to a bot that is no longer the Stars bot, for `keep` more (after a restart)."""
        listener = self._start(self._make(token))
        if listener is not None:
            self._retire(listener, keep)

    def _start(self, bot: Bot, after: _Listener | None = None) -> _Listener | None:
        if self._poll is None:
            return None
        return _Listener(bot.id, asyncio.create_task(_poll_after(after, self._poll, bot)))

    def _retire(self, listener: _Listener, keep: timedelta) -> None:
        listener.timer = asyncio.create_task(_stop_after(listener, keep))
        self._retired[listener.bot_id] = listener
        listener.task.add_done_callback(lambda _: self._forget(listener))

    def _forget(self, listener: _Listener) -> None:
        if self._retired.get(listener.bot_id) is listener:
            del self._retired[listener.bot_id]

    async def close(self) -> None:
        listeners = [self._current, *self._retired.values()]
        await asyncio.gather(*(_stop(listener) for listener in listeners))


async def _poll_after(old: _Listener | None, poll: Poller, bot: Bot) -> None:
    await _stop(old)
    await poll(bot)


async def _stop_after(listener: _Listener, keep: timedelta) -> None:
    await asyncio.sleep(keep.total_seconds())
    logger.info("The replaced Stars bot %s stops listening", listener.bot_id)
    listener.task.cancel()


async def _stop(listener: _Listener | None) -> None:
    if listener is None:
        return
    tasks = [listener.task] if listener.timer is None else [listener.task, listener.timer]
    for task in tasks:
        task.cancel()
    await asyncio.gather(*tasks, return_exceptions=True)


def load_previous(raw: str, now: datetime) -> list[tuple[str, datetime]]:
    """The replaced bots from `settings` whose time has not run out yet."""
    try:
        entries = [(str(e["token"]), datetime.fromisoformat(e["until"])) for e in json.loads(raw)]
    except (ValueError, KeyError, TypeError):
        return []  # nothing saved, or damaged: only the current bot listens
    return [(token, until) for token, until in entries if until > now]


def _dump_previous(entries: list[tuple[str, datetime]]) -> str:
    return json.dumps([{"token": token, "until": until.isoformat()} for token, until in entries])


async def switch(uow: Uow, stars: StarsBot, bot: Bot) -> None:
    """Saves `bot` as the Stars bot together with the tail of the one it replaces, then connects
    it. Whatever the database refuses leaves the old bot connected (a Notice, the new bot closed)."""
    now = utc_now()
    until = max(now, await uow.invoices.last_stars_deadline() or now) + HANDOVER
    saved = load_previous(await uow.settings.get(PREVIOUS), now)
    previous = stars.bot
    if previous is not None:
        saved = [(token, end) for token, end in saved if token != previous.token]
        saved.append((previous.token, until))
    saved = [(token, end) for token, end in saved if bot_id(token) != bot.id]  # it is current now
    try:
        await uow.settings.set(SETTING, bot.token)
        await uow.settings.set(PREVIOUS, _dump_previous(saved))
        await uow.settings.set(SINCE, now.isoformat())
        await uow.commit()
    except SQLAlchemyError as error:
        await uow.rollback()
        await bot.session.close()
        raise Notice("Не удалось сохранить токен: попробуйте ещё раз.") from error
    await stars.attach(bot, until - now)


def resume_previous(stars: StarsBot, raw: str) -> None:
    """At start: the replaced bots that still have invoices to be paid listen again."""
    now = utc_now()
    for token, until in load_previous(raw, now):
        if stars.bot is not None and bot_id(token) == stars.bot.id:
            continue
        try:
            stars.hold(token, until - now)
        except TokenValidationError as error:
            logger.error("A saved previous Stars bot token is malformed: %s", error)
