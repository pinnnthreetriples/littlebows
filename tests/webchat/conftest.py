import shutil
from collections.abc import AsyncIterator
from dataclasses import dataclass
from pathlib import Path

import pytest
from aiogram import Bot, Dispatcher
from aiogram.types import User
from aiohttp.test_utils import TestClient, TestServer
from alembic import command
from alembic.config import Config
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.fsm_storage import DbStorage
from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.db.models.shop import User as Account
from shop_bot.db.session import make_engine, make_sessionmaker
from shop_bot.main import build_dispatcher
from shop_bot.webapp.server import build_app
from shop_bot.webchat import files, setup
from shop_bot.webchat.bot import WebBot, WebSession
from shop_bot.webchat.chat import WebChat
from shop_bot.webchat.driver import Driver
from shop_bot.webchat.hub import Hub
from shop_bot.webchat.store import ChatStore
from shop_bot.webchat.updates import person
from tests import db_template
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, RecordingSession

WEB_USER = 5005
BUYER = 6006
SITE = "https://games.test"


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


@pytest.fixture
def site_config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, webapp_url=SITE, admin_ids=frozenset({1}))


@pytest.fixture
async def site_dp(
    site_config: Settings, sessionmaker: async_sessionmaker, tmp_path
) -> AsyncIterator[Dispatcher]:
    """The bot's dispatcher behind the site: Telegram's updates go to it too."""
    storage = DbStorage(f"sqlite+aiosqlite:///{tmp_path / 'fsm.db'}")
    yield build_dispatcher(site_config, sessionmaker, storage=storage)
    await storage.close()


@pytest.fixture
async def site(
    site_config: Settings,
    sessionmaker: async_sessionmaker,
    site_dp: Dispatcher,
    tmp_path,
    monkeypatch: pytest.MonkeyPatch,
) -> AsyncIterator[TestClient]:
    monkeypatch.setattr(setup, "STORE_URL", f"sqlite+aiosqlite:///{tmp_path / 'web.db'}")
    async with sessionmaker() as session:
        session.add(Account(id=BUYER, first_name="Вера", username="vera", lang="ru"))
        await session.commit()
    bot = Bot(TEST_TOKEN, session=RecordingSession())
    app = build_app(site_config, sessionmaker, bot, None, site_dp)
    async with TestClient(TestServer(app)) as client:
        yield client


@pytest.fixture(scope="session")
def migrated_file(
    tmp_path_factory: pytest.TempPathFactory, migrations_once: None, statements_once: None
) -> Path:
    file = tmp_path_factory.mktemp("migrated") / "bot.db"
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{file.as_posix()}")
    command.upgrade(config, "head")
    db_template.fill(file)
    return file


@pytest.fixture
async def migrated(tmp_path: Path, migrated_file: Path) -> AsyncIterator[async_sessionmaker]:
    """The database as production has it: built by the migrations, foreign keys enforced."""
    file = shutil.copyfile(migrated_file, tmp_path / "bot.db")
    engine = make_engine(f"sqlite+aiosqlite:///{file.as_posix()}")
    await db_template.now_in_settings(engine)
    yield make_sessionmaker(engine)
    await engine.dispose()
