"""The Stars payment check has database connections of its own: Telegram waits 10 seconds for its
answer, and a crowd in the shop or the game may hold every connection of the shop's."""

import asyncio
from datetime import datetime
from typing import Any

import pytest
from aiogram import Bot, Dispatcher
from aiogram.methods import AnswerPreCheckoutQuery, GetUpdates
from aiogram.types import Chat, Message, PreCheckoutQuery, SuccessfulPayment, Update, User
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine, async_sessionmaker

from shop_bot import main
from shop_bot.config import Settings
from shop_bot.db.session import make_engine, make_sessionmaker
from shop_bot.repos import video_wake
from shop_bot.services import day_visits
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, RecordingSession
from tests.unit.stars_fakes import CONFIG, OWNER, archive, invoice, recording_bot, row

STARS_TOKEN = "2:stars"  # noqa: S105 - a fake test token
AT_ONCE = 5  # s: half of what Telegram gives, and a sixth of the wait for a shop connection
POSTS = [f"https://t.me/c/1234567890/{n}" for n in (1, 2)]  # made up
BUYER = User(id=OWNER, is_bot=False, first_name="Тест", language_code="ru")


class Polled(RecordingSession):
    """The Stars bot's Telegram: gives the updates put into `updates`, keeps the check's answer."""

    def __init__(self) -> None:
        super().__init__()
        self.updates: asyncio.Queue[Update] = asyncio.Queue()
        self.verdicts: asyncio.Queue[AnswerPreCheckoutQuery] = asyncio.Queue()

    async def make_request(self, bot: Bot, method: Any, timeout: int | None = None) -> Any:
        if isinstance(method, GetUpdates):
            return [await self.updates.get()]
        if isinstance(method, AnswerPreCheckoutQuery):
            self.verdicts.put_nowait(method)
        return await super().make_request(bot, method, timeout)


async def _take_all(engine: AsyncEngine) -> list[AsyncConnection]:
    held = []
    while True:
        try:
            held.append(await asyncio.wait_for(engine.connect(), 1))
        except TimeoutError:
            return held


async def test_a_crowd_in_the_shop_does_not_hold_up_the_payment_check(
    engine: AsyncEngine, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The whole main.run(): the shop's polling is replaced by the crowd, the Stars one is real."""
    config = Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        database_url=engine.url.render_as_string(hide_password=False),
    )
    await archive(sessionmaker)
    payload = f"inv-{await invoice(sessionmaker)}"
    telegram = Polled()
    verdicts: list[AnswerPreCheckoutQuery] = []
    made: list[AsyncEngine] = []
    real_polling = Dispatcher.start_polling

    def making(url: str) -> AsyncEngine:
        made.append(make_engine(url))
        return made[-1]

    async def database(*_args: Any) -> tuple[AsyncEngine, async_sessionmaker]:
        return engine, sessionmaker

    async def attach(_config: Any, _maker: Any, stars: Any) -> None:
        await stars.attach(Bot(STARS_TOKEN, session=telegram))

    async def nothing(*_args: Any) -> None:
        return None

    async def polling(dp: Dispatcher, *bots: Bot, **kwargs: Any) -> None:
        if "shop_bot" in dp.workflow_data:  # the Stars bot's dispatcher
            return await real_polling(dp, *bots, **kwargs)
        held = await _take_all(engine)
        try:
            assert len(held) > 1
            query = PreCheckoutQuery(
                id="q", from_user=BUYER, currency="XTR", total_amount=160, invoice_payload=payload
            )
            telegram.updates.put_nowait(Update(update_id=1, pre_checkout_query=query))
            verdicts.append(await asyncio.wait_for(telegram.verdicts.get(), AT_ONCE))
        finally:
            for connection in held:
                await connection.close()

    monkeypatch.setattr(main, "setup_logging", lambda: None)
    monkeypatch.setattr(main, "Settings", lambda: config)
    monkeypatch.setattr(main, "make_engine", making)
    monkeypatch.setattr(main, "open_database", database)
    monkeypatch.setattr(main, "attach_stars", attach)
    for name in ("start_webapp", "refresh_menus", "run_forever", "run_ticker", "run_peeks"):
        monkeypatch.setattr(main, name, nothing)
    monkeypatch.setattr(main, "dispatch_videos", nothing)
    monkeypatch.setattr(main.broadcast_send, "resume", nothing)
    monkeypatch.setattr(Dispatcher, "start_polling", polling)
    await asyncio.wait_for(main.run(), 60)
    assert [verdict.ok for verdict in verdicts] == [True]
    [own] = made
    assert own.pool.checkedin() == 0  # ty: ignore[unresolved-attribute]


async def test_a_payment_on_its_own_connections_wakes_the_video_dispatcher(
    engine: AsyncEngine, sessionmaker: async_sessionmaker
) -> None:
    """The delivery queue is read through the shop's engine and filled here through another."""
    await archive(sessionmaker, POSTS)
    invoice_id = await invoice(sessionmaker)
    own = make_engine(engine.url.render_as_string(hide_password=False))
    dp = main.build_stars_dispatcher(CONFIG, make_sessionmaker(own), recording_bot())
    paid = SuccessfulPayment(
        currency="XTR",
        total_amount=160,
        invoice_payload=f"inv-{invoice_id}",
        telegram_payment_charge_id="ch-1",
        provider_payment_charge_id="",
    )
    chat = Chat(id=OWNER, type="private")
    message = Message(
        message_id=1, date=datetime.now(), chat=chat, from_user=BUYER, successful_payment=paid
    )
    woken = asyncio.Event()
    video_wake.listen(woken)
    try:
        await dp.feed_update(recording_bot(), Update(update_id=1, message=message))
    finally:
        video_wake.forget(woken)
        await day_visits.drain()  # as main.run() does before it closes the connections
        await own.dispose()
    assert woken.is_set()
    assert (await row(sessionmaker, invoice_id)).status == "delivering"
