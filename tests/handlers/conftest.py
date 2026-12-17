import asyncio
from collections.abc import AsyncIterator, Iterator

import pytest
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.fsm_storage import DbStorage
from shop_bot.handlers.admin import broadcast_send, stats_picture
from shop_bot.main import build_dispatcher
from shop_bot.repos.uow import Uow
from shop_bot.services import uploads
from shop_bot.services.cards.model import Card
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter, RecordingSession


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
    # A broadcast still saves its screen to the storage when the test is over: let it finish,
    # or the storage closes under it and leaves a connection open.
    await asyncio.gather(*broadcast_send._tasks, return_exceptions=True)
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


@pytest.fixture(autouse=True)
def drawn(monkeypatch: pytest.MonkeyPatch) -> Iterator[list[Card]]:
    """The cards the statistics screens asked to draw. The drawing is tested in tests/unit; here
    it is a stub, so a screen test stays quick. No picture is remembered from another test."""
    cards: list[Card] = []

    def fake_render(card: Card) -> bytes:
        cards.append(card)
        return b"png"

    monkeypatch.setattr(stats_picture, "render", fake_render)
    uploads.forget_all()
    yield cards
    uploads.forget_all()
