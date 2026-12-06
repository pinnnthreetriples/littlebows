from collections.abc import AsyncIterator
from pathlib import Path

import pytest
from aiogram.fsm.storage.memory import MemoryStorage
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from shop_bot.config import Settings
from shop_bot.db.base import Base
from shop_bot.db.session import make_engine, make_sessionmaker
from shop_bot.repos.uow import Uow
from shop_bot.services import throttle, translate, uploads, video_card
from shop_bot.services.live_screen import SLOTS
from shop_bot.services.seed import seed


@pytest.fixture(autouse=True)
def fresh_screens() -> None:
    """Each test starts with no remembered screens: chat ids repeat between tests."""
    SLOTS.bind(MemoryStorage(), 0)


@pytest.fixture(autouse=True)
def no_env_file(monkeypatch: pytest.MonkeyPatch) -> None:
    """Tests never read the real .env: its tokens, admins and database are not theirs."""
    monkeypatch.setitem(Settings.model_config, "env_file", None)


@pytest.fixture(autouse=True)
def no_translation_network(monkeypatch: pytest.MonkeyPatch) -> None:
    """Tests never call MyMemory: a fake engine answers "<language>: <text>"."""

    async def fake(_client: object, text: str, _source: str, target: str, _email: object) -> str:
        return f"{target}: {text}"

    monkeypatch.setattr(translate, "_request", fake)


@pytest.fixture(autouse=True)
async def translations_finish() -> AsyncIterator[None]:
    """Background translations end inside their own test, and none is remembered by the next."""
    translate.clear_cache()
    yield
    await translate.drain()


@pytest.fixture(autouse=True)
def drawn_cards(monkeypatch: pytest.MonkeyPatch) -> None:
    """The videos screen's card is "drawn" as b"png" at once and nothing is remembered from an
    earlier test; the drawing itself is tested in tests/unit/test_video_card_draw.py."""
    uploads.forget_all()
    video_card.forget_failed()
    monkeypatch.setattr(video_card, "render", lambda _card: b"png")


@pytest.fixture(autouse=True)
def no_cooldown(monkeypatch: pytest.MonkeyPatch) -> None:
    """Tests press buttons faster than any person; the cooldown has tests of its own."""
    throttle.reset()
    monkeypatch.setattr(throttle, "COOLDOWN_SECONDS", 0.0)


@pytest.fixture
async def engine() -> AsyncIterator[AsyncEngine]:
    engine = create_async_engine(
        "sqlite+aiosqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield engine
    await translate.drain()  # background jobs still use the engine: end them before closing it
    await engine.dispose()


@pytest.fixture
async def sessionmaker(engine: AsyncEngine) -> AsyncIterator[async_sessionmaker]:
    maker = make_sessionmaker(engine)
    async with maker() as session:
        await seed(session)
    yield maker


@pytest.fixture
async def uow(sessionmaker: async_sessionmaker) -> AsyncIterator[Uow]:
    async with sessionmaker() as session:
        yield Uow(session)


@pytest.fixture
async def filedb(tmp_path: Path) -> AsyncIterator[async_sessionmaker]:
    """The production engine (make_engine: a file SQLite in WAL mode) with the demo catalog:
    for races between sessions, which the in-memory StaticPool cannot show."""
    engine = make_engine(f"sqlite+aiosqlite:///{tmp_path.as_posix()}/file.db")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    maker = make_sessionmaker(engine)
    async with maker() as session:
        await seed(session)
    yield maker
    await translate.drain()  # as in `engine`: jobs end before the connections are closed
    await engine.dispose()
