from collections.abc import AsyncIterator

import pytest
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from shop_bot.config import Settings
from shop_bot.db.base import Base
from shop_bot.db.session import make_sessionmaker
from shop_bot.payments.rates import RATES
from shop_bot.repos.uow import Uow
from shop_bot.services import throttle
from shop_bot.services.seed import seed


@pytest.fixture(autouse=True)
def rouble_rate(monkeypatch: pytest.MonkeyPatch) -> None:
    async def fixed_rate() -> float:
        return 100.0

    monkeypatch.setattr(RATES, "cbr_usd", fixed_rate)


@pytest.fixture(autouse=True)
def no_env_file(monkeypatch: pytest.MonkeyPatch) -> None:
    """Tests never read the real .env: its tokens, admins and database are not theirs."""
    monkeypatch.setitem(Settings.model_config, "env_file", None)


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
    await engine.dispose()


@pytest.fixture
async def sessionmaker(engine: AsyncEngine) -> AsyncIterator[async_sessionmaker]:
    maker = make_sessionmaker(engine)
    async with maker() as session:
        await seed(session, demo=True)
    yield maker


@pytest.fixture
async def uow(sessionmaker: async_sessionmaker) -> AsyncIterator[Uow]:
    async with sessionmaker() as session:
        yield Uow(session)
