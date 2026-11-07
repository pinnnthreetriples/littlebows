"""The Stars bot: the separate bot that issues Stars invoices and receives their payments.

It can be replaced while the shop runs (admin panel → «💳 Оплата»). The token chosen there is kept
in the `settings` table and wins over STARS_BOT_TOKEN of the .env file at the next start.

Invoices already issued by the previous bot are paid at that bot, so it keeps listening for as
long as an invoice can live, then stops. A restart inside that window forgets it: Telegram keeps
the unread payments of a bot for 24 hours, so they arrive once it is connected again."""

import asyncio
import logging
from collections.abc import Callable, Coroutine
from datetime import timedelta
from typing import Any

from aiogram import Bot
from aiogram.client.default import DefaultBotProperties
from aiogram.exceptions import TelegramAPIError, TelegramUnauthorizedError
from aiogram.utils.token import TokenValidationError

from shop_bot.services.errors import Notice

logger = logging.getLogger(__name__)

SETTING = "stars_bot_token"
# Added to the invoice lifetime: a payment started in the last minute still reaches the old bot.
HANDOVER = timedelta(minutes=10)

Poller = Callable[[Bot], Coroutine[Any, Any, None]]
Maker = Callable[[str], Bot]


def real_bot(token: str) -> Bot:
    return Bot(token, default=DefaultBotProperties())


class StarsBot:
    """Whoever holds the current Stars bot; `bot` is None while Stars are not set up."""

    def __init__(
        self, poll: Poller | None = None, bot: Bot | None = None, make: Maker = real_bot
    ) -> None:
        self._poll = poll  # runs the bot's updates until cancelled; None: nothing is listened to
        self._make = make
        self.bot = bot
        self._task: asyncio.Task | None = None
        self._retiring: set[asyncio.Task] = set()

    async def open(self, token: str, shop: Bot) -> Bot:
        """A bot for `token`, proven to exist and not yet connected; a Notice says what is wrong."""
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
        if self.bot is not None and bot.id == self.bot.id:
            raise Notice("Этот бот уже подключён для оплаты звёздами.")
        try:
            await bot.me()
        except TelegramUnauthorizedError as error:
            raise Notice("Telegram не принял этот токен: он неверный или уже отозван.") from error
        except TelegramAPIError as error:
            logger.warning("The new Stars bot could not be checked: %s", error)
            raise Notice("Не удалось проверить токен: Telegram не ответил.") from error

    def attach(self, bot: Bot | None, keep_previous: timedelta = timedelta(0)) -> None:
        """Makes `bot` the Stars bot at once. The previous one stops listening after
        `keep_previous` (its open invoices can still be paid until then)."""
        previous = self._task
        self.bot = bot
        self._task = None
        if bot is not None and self._poll is not None:
            self._task = asyncio.create_task(self._poll(bot))
        if previous is not None:
            retiring = asyncio.create_task(_retire(previous, keep_previous))
            self._retiring.add(retiring)
            retiring.add_done_callback(self._retiring.discard)

    async def close(self) -> None:
        tasks = [task for task in (self._task, *self._retiring) if task is not None]
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)


async def _retire(task: asyncio.Task, delay: timedelta) -> None:
    try:
        await asyncio.sleep(delay.total_seconds())
    finally:  # also when the shop stops meanwhile
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)
