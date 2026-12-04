"""Fixtures of the premium screens: both payment bots and CryptoBot are configured."""

from collections.abc import AsyncIterator

import pytest
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.main import build_dispatcher, build_stars_dispatcher
from shop_bot.services.stars_bot import StarsBot
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter, RecordingSession

STARS_TOKEN = "2:stars"  # noqa: S105 - fake test token


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=(ADMIN_ID, ADMIN_ID + 1),  # the first is the main admin
        stars_bot_token=STARS_TOKEN,
        cryptobot_token=CB_TOKEN,
        cryptobot_api_base=CB_API,
        mymemory_api_base="https://mm.test/",
    )


@pytest.fixture
async def stars_bot() -> AsyncIterator[Bot]:
    bot = Bot(STARS_TOKEN, session=RecordingSession())
    yield bot
    await bot.session.close()


@pytest.fixture
def dp(config: Settings, sessionmaker: async_sessionmaker, stars_bot: Bot):
    return build_dispatcher(config, sessionmaker, StarsBot(bot=stars_bot))


@pytest.fixture
def payer(config: Settings, sessionmaker: async_sessionmaker, bot: Bot, stars_bot: Bot) -> Chatter:
    assert isinstance(stars_bot.session, RecordingSession)
    stars_dp = build_stars_dispatcher(config, sessionmaker, bot)
    return Chatter(stars_dp, stars_bot, stars_bot.session, USER_ID)


@pytest.fixture
async def other_admin(dp, bot: Bot, sessionmaker: async_sessionmaker) -> Chatter:
    """An admin who is not the main one."""
    assert isinstance(bot.session, RecordingSession)
    return Chatter(dp, bot, bot.session, ADMIN_ID + 1)
