"""The pool of Stars bots changed by an admin while a rotation is replacing the full bot."""

import asyncio
from collections.abc import Awaitable, Callable
from datetime import timedelta
from typing import Any

import pytest
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import StarsPayment
from shop_bot.repos.uow import Uow
from shop_bot.services import stars_pool
from shop_bot.services.lifetime import utc_now
from shop_bot.services.stars_bot import POOL, SINCE, StarsBot
from shop_bot.services.stars_pool import LIMIT, Spare, dump
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, RecordingSession

FULL, NEXT, OTHER, NEW = "2:full", "3:next", "4:other", "5:new"
CONFIG = Settings(bot_token=TEST_TOKEN, admin_ids=frozenset({ADMIN_ID}))


class Slow(RecordingSession):
    """The bot that takes over: Telegram confirms its token only once `answer` is set."""

    def __init__(self) -> None:
        super().__init__()
        self.asked, self.answer = asyncio.Event(), asyncio.Event()

    async def make_request(self, bot: Bot, method: Any, timeout: int | None = None) -> Any:
        self.asked.set()
        await self.answer.wait()
        return await super().make_request(bot, method, timeout)


class Watched(asyncio.Lock):
    """Tells when somebody has to wait for it."""

    def __init__(self) -> None:
        super().__init__()
        self.waited = asyncio.Event()

    async def acquire(self) -> bool:
        if self.locked():
            self.waited.set()
        return await super().acquire()


async def _full(maker: async_sessionmaker) -> None:
    async with maker() as session:
        uow = Uow(session)
        await uow.settings.set(LIMIT, "100")
        await uow.settings.set(POOL, dump([Spare(NEXT, "next"), Spare(OTHER, "other")]))
        await uow.settings.set(SINCE, (utc_now() - timedelta(hours=1)).isoformat())
        payment = StarsPayment(charge_id="c", payer_id=1, payload="p", currency="XTR")
        payment.total_amount, payment.status, payment.received_at = 150, "credited", utc_now()
        await uow.stars_payments.add(payment)
        await uow.commit()


async def _add(uow: Uow, stars: StarsBot, shop: Bot) -> None:
    await stars_pool.add(uow, stars, shop, NEW)


async def _remove(uow: Uow, _stars: StarsBot, _shop: Bot) -> None:
    await stars_pool.remove(uow, 4)


@pytest.mark.parametrize(
    ("change", "left"), [(_add, {OTHER, NEW, FULL}), (_remove, {FULL})], ids=["add", "remove"]
)
async def test_a_change_during_a_rotation_is_kept(
    filedb: async_sessionmaker,
    monkeypatch: pytest.MonkeyPatch,
    change: Callable[[Uow, StarsBot, Bot], Awaitable[None]],
    left: set[str],
) -> None:
    await _full(filedb)
    lock = Watched()
    monkeypatch.setattr(stars_pool, "_lock", lock)
    slow, shop = Slow(), Bot(TEST_TOKEN, session=RecordingSession())

    def make(token: str) -> Bot:
        return Bot(token, session=slow if token == NEXT else RecordingSession())

    stars = StarsBot(make=make, bot=make(FULL))

    async def rotate() -> None:
        async with filedb() as session:
            await stars_pool.rotate(Uow(session), stars, shop, CONFIG)

    async def admin() -> None:
        async with filedb() as session:
            uow = Uow(session)
            await uow.settings.set("video_min", "7")  # what the admin's update wrote before
            await change(uow, stars, shop)
            await uow.commit()

    rotation = asyncio.create_task(rotate())
    await slow.asked.wait()  # the pool is read, the next bot is being asked
    changing = asyncio.create_task(admin())
    waiting = asyncio.create_task(lock.waited.wait())
    await asyncio.wait({changing, waiting}, return_when=asyncio.FIRST_COMPLETED)
    slow.answer.set()
    await asyncio.gather(rotation, changing)
    waiting.cancel()
    assert stars.bot is not None and stars.bot.token == NEXT
    async with filedb() as session:
        assert {spare.token for spare in await stars_pool.spares(Uow(session))} == left
