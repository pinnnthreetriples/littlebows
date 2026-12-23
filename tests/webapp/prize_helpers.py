"""Shared pieces of the tests of a prize's message: the shop with its job and a Telegram that fails.
The fixtures are used by importing them (`from … import shop as shop`)."""

from collections.abc import AsyncIterator, Iterator
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

import pytest
from aiogram import Bot
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import Order, User
from shop_bot.services import jobs
from shop_bot.services.games import deliver
from shop_bot.services.lifetime import utc_now
from tests.flaky_telegram import FlakyTelegram
from tests.handlers.harness import TEST_TOKEN, RecordingSession
from tests.handlers.harness_calls import as_plain
from tests.webapp.conftest import LINKS, PLAYER, open_game
from tests.webapp.deck_helpers import play

MINUTE = timedelta(minutes=1)


@dataclass
class Shop:
    maker: async_sessionmaker
    bot: Bot
    telegram: FlakyTelegram
    config: Settings
    now: datetime  # for the prizes' messages; the other steps of the job have the real time

    async def tick(self) -> None:
        await jobs.tick(self.bot, self.maker, self.config)

    async def job(self, during: timedelta) -> None:
        """The job of `during`, a tick a minute."""
        end = self.now + during
        while self.now < end:
            self.now += MINUTE
            await self.tick()

    def heard(self, part: str = "приз колеса удачи") -> list[str]:
        return heard(self.telegram, part)


def heard(telegram: RecordingSession, part: str = "приз колеса удачи") -> list[str]:
    """The messages with `part` the player got."""
    calls = [c for c in telegram.calls if getattr(c, "chat_id", None) == PLAYER]
    found = [as_plain(c).text for c in calls if type(c).__name__.startswith("Send")]
    return [message for message in found if part in message]


async def untold(maker: async_sessionmaker, **values: Any) -> int:
    """An order of the player's nobody told of yet, made two minutes ago."""
    row: dict[str, Any] = {"source": "game", "status": "delivered", "content": LINKS[0]}
    row |= {"product_name": "1 видео", "price_cents": 0, "total_cents": 0}
    row |= {"created_at": utc_now() - 2 * MINUTE}
    async with maker() as session:
        if await session.get(User, PLAYER) is None:
            session.add(User(id=PLAYER, first_name="Анна", lang="ru"))
            await session.flush()
        order = Order(user_id=PLAYER, **(row | values))
        session.add(order)
        await session.commit()
        return order.id


async def won(web: TestClient, maker: async_sessionmaker, **extra: object) -> dict[str, Any]:
    """The answer to a play that won two videos (plain links)."""
    game_id, tier_id = await open_game(maker, prizes=((2, 1),))
    resp = await play(web, game_id, tier_id, "told-req-0001", **extra)
    assert resp.status == 200
    return await resp.json()


@pytest.fixture
def telegram() -> FlakyTelegram:
    return FlakyTelegram()


@pytest.fixture
async def bot(telegram: FlakyTelegram) -> AsyncIterator[Bot]:
    bot = Bot(TEST_TOKEN, session=telegram)
    yield bot
    await bot.session.close()


@pytest.fixture
def shop(
    sessionmaker: async_sessionmaker,
    bot: Bot,
    telegram: FlakyTelegram,
    config: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> Iterator[Shop]:
    """The bot has just started; the menus the job brings to the player are not looked at."""

    async def nothing(*_args: object) -> None: ...

    shop = Shop(sessionmaker, bot, telegram, config, utc_now())
    monkeypatch.setattr(jobs, "restore_menus", nothing)
    monkeypatch.setattr(deliver, "utc_now", lambda: shop.now)
    _forget()
    yield shop
    _forget()


def _forget() -> None:
    deliver._retries.forget()
    deliver._told.clear()
