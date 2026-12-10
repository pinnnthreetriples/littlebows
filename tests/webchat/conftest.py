from collections.abc import AsyncIterator
from dataclasses import dataclass

import pytest
from aiogram import Bot
from aiogram.types import User
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.fsm_storage import DbStorage
from shop_bot.main import build_dispatcher
from shop_bot.webchat import files
from shop_bot.webchat.bot import WebBot, WebSession
from shop_bot.webchat.chat import WebChat
from shop_bot.webchat.driver import Driver
from shop_bot.webchat.hub import Hub
from shop_bot.webchat.store import ChatStore
from shop_bot.webchat.updates import person
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, RecordingSession

WEB_USER = 5005


@dataclass
class Web:
    driver: Driver
    chat: WebChat
    telegram: RecordingSession  # what reached Telegram
    store: ChatStore

    def user(self, user_id: int = WEB_USER) -> User:
        return person(user_id, "Веб", "webby", "ru")


@pytest.fixture(autouse=True)
def files_in_tmp(tmp_path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(files, "UPLOADS", tmp_path / "web_files")
    monkeypatch.setattr(files, "CACHE", tmp_path / "web_cache")


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=frozenset({ADMIN_ID}))


@pytest.fixture
async def web(config: Settings, sessionmaker: async_sessionmaker, tmp_path) -> AsyncIterator[Web]:
    storage = DbStorage(f"sqlite+aiosqlite:///{tmp_path / 'fsm.db'}")
    dp = build_dispatcher(config, sessionmaker, storage=storage)
    store = ChatStore(f"sqlite+aiosqlite:///{tmp_path / 'web.db'}")
    chat = WebChat(store, Hub(), TEST_TOKEN)
    telegram = RecordingSession()
    real = Bot(TEST_TOKEN, session=telegram)
    bot = WebBot(TEST_TOKEN, session=WebSession(real.session, chat))
    yield Web(Driver(dp, bot, chat), chat, telegram, store)
    await store.close()
    await storage.close()
