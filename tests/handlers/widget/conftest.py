"""Fixtures of the video card tests: the Stars bot is configured, and every test starts with the
archive stocked and the buyer known."""

from collections.abc import AsyncIterator

import pytest
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.main import build_dispatcher
from shop_bot.services.stars_bot import StarsBot
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, RecordingSession
from tests.handlers.promo.helpers import archive

STARS_TOKEN = "2:stars"  # noqa: S105 - fake test token


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN, admin_ids=frozenset({ADMIN_ID}), stars_bot_token=STARS_TOKEN
    )


@pytest.fixture
async def stars_bot() -> AsyncIterator[Bot]:
    bot = Bot(STARS_TOKEN, session=RecordingSession())
    yield bot
    await bot.session.close()


@pytest.fixture
def dp(config: Settings, sessionmaker: async_sessionmaker, stars_bot: Bot):
    return build_dispatcher(config, sessionmaker, StarsBot(bot=stars_bot))


@pytest.fixture(autouse=True)
async def stocked(sessionmaker: async_sessionmaker) -> None:
    await archive(sessionmaker, count=60)
