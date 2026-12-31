"""The Stars bot is stopped while it handles a payment. Telegram has already been told that the
update arrived and never sends it again, so the handler is waited for, but not for ever."""

import asyncio
from collections.abc import Callable
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from aiogram import Bot, Dispatcher
from aiogram.exceptions import TelegramServerError
from aiogram.methods import GetMe, GetUpdates
from aiogram.types import Chat, Message, Update, User
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot import main
from shop_bot.services import stars_bot, stars_paid
from shop_bot.services.stars_bot import StarsBot
from tests.handlers.harness import TEST_TOKEN, RecordingSession
from tests.unit.stars_fakes import CONFIG, OWNER, invoice, payment, recording_bot, saved

STARS, REISSUED, OTHER = "2:stars", "2:reissued", "3:other"
CHARGE = "ch-1"
SOON = 3  # s: far below the real wait for the handlers


class Telegram(RecordingSession):
    """Gives the updates put into `updates`; `confirmed` once they are asked for again."""

    def __init__(self) -> None:
        super().__init__()
        self.updates: asyncio.Queue[Update] = asyncio.Queue()
        self.confirmed = asyncio.Event()
        self.asked = 0
        self.closed = False

    async def make_request(self, bot: Bot, method: Any, timeout: int | None = None) -> Any:
        if isinstance(method, GetUpdates):
            self.asked += 1
            if method.offset:
                self.confirmed.set()
            return [await self.updates.get()]
        return await super().make_request(bot, method, timeout)

    async def close(self) -> None:
        self.closed = True


class Saving:
    """The save of a payment, held until `go`; it goes on with the real one."""

    def __init__(self, telegram: Telegram) -> None:
        self.telegram = telegram
        self.begun, self.go = asyncio.Event(), asyncio.Event()
        self.closed_early = False
        self.real = stars_paid.save

    async def __call__(self, *args: Any) -> Any:
        self.begun.set()
        await self.go.wait()
        self.closed_early = self.telegram.closed
        return await self.real(*args)


@pytest.fixture
def telegram() -> Telegram:
    return Telegram()


@pytest.fixture
def saving(telegram: Telegram, monkeypatch: pytest.MonkeyPatch) -> Saving:
    held = Saving(telegram)
    monkeypatch.setattr(stars_paid, "save", held)
    return held


@pytest.fixture
def stars(sessionmaker: async_sessionmaker) -> StarsBot:
    return main.build_stars(CONFIG, sessionmaker, sessionmaker, recording_bot())


async def _pay(maker: async_sessionmaker, telegram: Telegram, saving: Saving) -> None:
    """A payment whose handler is saving it, and which Telegram will not send again."""
    paid = payment(f"inv-{await invoice(maker)}", CHARGE)
    message = Message(
        message_id=1,
        date=datetime.now(),
        chat=Chat(id=OWNER, type="private"),
        from_user=User(id=OWNER, is_bot=False, first_name="Тест"),
        successful_payment=paid,
    )
    telegram.updates.put_nowait(Update(update_id=1, message=message))
    async with asyncio.timeout(SOON):
        await saving.begun.wait()
        await telegram.confirmed.wait()


async def _until(done: Callable[[], bool]) -> None:
    async with asyncio.timeout(SOON):
        while not done():
            await asyncio.sleep(0.005)


async def test_a_payment_being_saved_is_finished_before_the_shop_closes(
    sessionmaker: async_sessionmaker, stars: StarsBot, telegram: Telegram, saving: Saving
) -> None:
    await stars.attach(Bot(STARS, session=telegram))
    await _pay(sessionmaker, telegram, saving)
    closing = asyncio.create_task(stars.close())
    await asyncio.sleep(0.05)
    assert not closing.done()
    again = asyncio.create_task(stars.close())  # a second stop must not cut the first one short
    await asyncio.sleep(0.05)
    asked = telegram.asked
    saving.go.set()
    async with asyncio.timeout(SOON):
        await asyncio.gather(closing, again)
    row = await saved(sessionmaker, CHARGE)
    assert row is not None and row.status == "credited"
    assert not saving.closed_early and telegram.closed
    assert telegram.asked == asked  # no update was taken meanwhile


async def test_a_replaced_bot_whose_time_is_up_finishes_its_payment_and_asks_no_more(
    sessionmaker: async_sessionmaker, stars: StarsBot, telegram: Telegram, saving: Saving
) -> None:
    await stars.attach(Bot(STARS, session=telegram))
    await _pay(sessionmaker, telegram, saving)
    await stars.attach(Bot(OTHER, session=Telegram()), keep_previous=timedelta(0))
    await asyncio.sleep(0.05)
    asked = telegram.asked
    closing = asyncio.create_task(stars.close())  # the shop stops while the old bot finishes
    await asyncio.sleep(0.05)
    assert not closing.done()
    saving.go.set()
    async with asyncio.timeout(SOON):
        await closing
    assert await saved(sessionmaker, CHARGE) is not None
    assert not saving.closed_early and telegram.asked == asked


async def test_a_reissued_token_listens_once_the_old_listener_has_finished(
    sessionmaker: async_sessionmaker, stars: StarsBot, telegram: Telegram, saving: Saving
) -> None:
    await stars.attach(Bot(STARS, session=telegram))
    await _pay(sessionmaker, telegram, saving)
    fresh = Telegram()
    async with asyncio.timeout(SOON):  # the caller may be that payment's handler
        await stars.attach(Bot(REISSUED, session=fresh))
    await asyncio.sleep(0.05)
    assert fresh.asked == 0  # two listeners of one bot would fight
    saving.go.set()
    await _until(lambda: fresh.asked > 0)
    assert await saved(sessionmaker, CHARGE) is not None
    await stars.close()


async def test_the_shop_closing_right_after_a_reissued_token_waits_for_the_old_listener(
    sessionmaker: async_sessionmaker, stars: StarsBot, telegram: Telegram, saving: Saving
) -> None:
    await stars.attach(Bot(STARS, session=telegram))
    await _pay(sessionmaker, telegram, saving)
    fresh = Telegram()
    await stars.attach(Bot(REISSUED, session=fresh))
    await asyncio.sleep(0.05)
    closing = asyncio.create_task(stars.close())
    await asyncio.sleep(0.05)
    assert not closing.done()
    saving.go.set()
    async with asyncio.timeout(SOON):
        await closing
    assert await saved(sessionmaker, CHARGE) is not None
    assert fresh.asked == 0


@pytest.mark.parametrize("stubborn", [False, True], ids=["endless", "ignores its cancellation"])
async def test_a_handler_that_never_ends_does_not_hold_the_stop(
    sessionmaker: async_sessionmaker,
    stars: StarsBot,
    telegram: Telegram,
    saving: Saving,
    monkeypatch: pytest.MonkeyPatch,
    stubborn: bool,
) -> None:
    monkeypatch.setattr(stars_bot, "HANDLERS_SECONDS", 0.05)
    monkeypatch.setattr(stars_bot, "GIVE_UP_SECONDS", 0.2)
    release = asyncio.Event()

    async def endless(*_args: Any) -> None:
        saving.begun.set()
        try:
            await asyncio.Event().wait()
        finally:
            if stubborn:
                await release.wait()

    monkeypatch.setattr(stars_paid, "save", endless)
    await stars.attach(Bot(STARS, session=telegram))
    await _pay(sessionmaker, telegram, saving)
    async with asyncio.timeout(SOON):
        await stars.close()
    assert telegram.closed
    release.set()
    left = asyncio.all_tasks() - {asyncio.current_task()}
    if left:  # the handler lets its database go before the test does
        await asyncio.wait(left, timeout=SOON)


async def test_a_bot_telegram_does_not_answer_for_yet_is_closed_at_once(stars: StarsBot) -> None:
    class Silent(Telegram):
        async def make_request(self, bot: Bot, method: Any, timeout: int | None = None) -> Any:
            if isinstance(method, GetMe):
                self.asked += 1
                raise TelegramServerError(method=method, message="Bad Gateway")
            return await super().make_request(bot, method, timeout)

    silent = Silent()
    await stars.attach(Bot(STARS, session=silent))
    await _until(lambda: silent.asked > 0)
    async with asyncio.timeout(SOON):
        await stars.close()
    assert silent.closed and silent.asked == 1


async def test_a_polling_that_has_ended_is_closed_at_once(
    stars: StarsBot, telegram: Telegram, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def refused(*_args: Any, **_kwargs: Any) -> None:
        raise TelegramServerError(method=GetMe(), message="Bad Gateway")

    monkeypatch.setattr(Dispatcher, "start_polling", refused)
    await stars.attach(Bot(STARS, session=telegram))
    await _until(lambda: not stars.listening)
    async with asyncio.timeout(SOON):
        await stars.close()
    assert telegram.closed


async def test_the_shop_bot_is_closed_after_the_stars_bot(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The last payments are answered through the shop bot."""
    order: list[str] = []

    class Shop(RecordingSession):
        async def close(self) -> None:
            order.append("shop bot")

    class Stars(StarsBot):
        async def close(self) -> None:
            order.append("stars bot")

    class Engine:
        async def dispose(self) -> None:
            order.append("database")

    async def made(*_args: Any) -> Bot:
        return Bot(TEST_TOKEN, session=Shop())

    async def database(*_args: Any) -> tuple[Engine, async_sessionmaker]:
        return Engine(), sessionmaker

    async def nothing(*_args: Any, **_kwargs: Any) -> None:
        return None

    def stars_sessions(_engine, *, peeks_dir: Path):
        assert peeks_dir == CONFIG.peeks_dir
        return sessionmaker

    monkeypatch.setattr(main, "setup_logging", lambda: None)
    monkeypatch.setattr(main, "Settings", lambda: CONFIG)
    monkeypatch.setattr(main, "open_database", database)
    monkeypatch.setattr(main, "make_engine", lambda _url: Engine())
    monkeypatch.setattr(main, "make_sessionmaker", stars_sessions)
    monkeypatch.setattr(main, "make_bot", made)
    monkeypatch.setattr(main, "build_stars", lambda *_args: Stars())
    for name in ("start_webapp", "refresh_menus", "run_forever", "run_ticker", "run_peeks"):
        monkeypatch.setattr(main, name, nothing)
    monkeypatch.setattr(main, "dispatch_videos", nothing)
    monkeypatch.setattr(Dispatcher, "start_polling", nothing)
    await asyncio.wait_for(main.run(), 10)
    assert order == ["stars bot", "shop bot", "database", "database"]
