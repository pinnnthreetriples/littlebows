from collections.abc import AsyncIterator

import pytest
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.fsm_storage import DbStorage
from shop_bot.main import build_dispatcher
from shop_bot.repos.uow import Uow
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter, RecordingSession


@pytest.fixture(autouse=True)
def captcha_digits(monkeypatch: pytest.MonkeyPatch) -> None:
    """The chat harness types the image's code like a new customer."""
    monkeypatch.setattr("shop_bot.services.captcha.new_code", lambda: "37294")


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        mymemory_api_base="https://mm.test/",
    )


@pytest.fixture
async def bot() -> AsyncIterator[Bot]:
    bot = Bot(TEST_TOKEN, session=RecordingSession())
    yield bot
    await bot.session.close()


@pytest.fixture
async def dp(config: Settings, sessionmaker: async_sessionmaker, tmp_path):
    # The real storage, so every test also checks that steps survive in the database.
    storage = DbStorage(f"sqlite+aiosqlite:///{tmp_path / 'fsm.db'}")
    yield build_dispatcher(config, sessionmaker, storage=storage)
    await storage.close()


@pytest.fixture
def client(dp, bot: Bot) -> Chatter:
    assert isinstance(bot.session, RecordingSession)
    return Chatter(dp, bot, bot.session, USER_ID)


@pytest.fixture
async def admin(dp, bot: Bot, sessionmaker: async_sessionmaker) -> Chatter:
    # Most admin tests edit live screens, so the inline edit rows start switched on here.
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(f"edit_mode:{ADMIN_ID}", "1")
        await uow.commit()
    assert isinstance(bot.session, RecordingSession)
    return Chatter(dp, bot, bot.session, ADMIN_ID)
