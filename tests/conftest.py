import shutil
from collections.abc import AsyncIterator, Iterator
from pathlib import Path
from typing import Any

import pytest
from aiogram.fsm.storage.memory import MemoryStorage
from alembic import command
from alembic.script import ScriptDirectory
from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db import session as db_session
from shop_bot.db.session import make_engine, make_sessionmaker
from shop_bot.repos import settings
from shop_bot.repos.uow import Uow
from shop_bot.services import day_visits, suspicion, throttle, translate
from shop_bot.services.games import wins_feed
from shop_bot.services.games.wallet import TOPUP_KEY
from shop_bot.services.live_screen import SLOTS
from shop_bot.services.repeat import runner as repeat_runner
from tests import db_template, migration_cache, one_dialect
from tests.analytics_capture import Recorder, recording
from tests.sentry_capture import Capture, capturing

LONGEST = "test_thousand_customers_are_drained_without_loss_or_duplicate"
SLOW_MACHINE = 60  # seconds a file database waits for a write lock


def pytest_collection_modifyitems(items: list[pytest.Item]) -> None:
    """The longest test starts first, whatever order pytest-randomly made: started last, it alone
    kept the whole run waiting. The others stay in their random order."""
    items.sort(key=lambda item: item.name != LONGEST)


@pytest.fixture(scope="session", autouse=True)
def migrations_once(tmp_path_factory: pytest.TempPathFactory) -> Iterator[None]:
    """Each migration runs once per test process: an empty file starts from a migrated copy."""
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(ScriptDirectory, "from_config", migration_cache.scripts_once())
        patch.setattr(
            command, "upgrade", migration_cache.cached(tmp_path_factory.mktemp("alembic"))
        )
        yield


@pytest.fixture(scope="session", autouse=True)
def statements_once() -> Iterator[None]:
    """Each statement is compiled once per test process, as in the bot (tests/one_dialect.py)."""
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(db_session, "create_async_engine", one_dialect.shared())
        yield


@pytest.fixture(autouse=True)
def fresh_screens() -> None:
    """Each test starts with no remembered screens: chat ids repeat between tests."""
    SLOTS.bind(MemoryStorage(), 0)


@pytest.fixture
def topup_on(monkeypatch: pytest.MonkeyPatch) -> None:
    """The game stars are sold: closed as shipped (services/games/wallet.py), its code stays."""
    monkeypatch.setitem(settings.DEFAULTS, TOPUP_KEY, "1")


@pytest.fixture(autouse=True)
def no_built_wins_feed() -> None:
    """No test sees the winners' feed another test built: it is kept for the whole process."""
    wins_feed.reset()


@pytest.fixture(autouse=True)
def no_env_file(monkeypatch: pytest.MonkeyPatch) -> None:
    """Tests never read the real .env: its tokens, admins and database are not theirs."""
    monkeypatch.setitem(Settings.model_config, "env_file", None)


@pytest.fixture(autouse=True)
def wrong_settings_raise(monkeypatch: pytest.MonkeyPatch) -> None:
    """A setting with a name, a kind or a value that is not in repos/settings_list.py fails the
    test; the bot itself only logs it."""

    def fail(key: str, what: str) -> None:
        raise AssertionError(f"setting {key}: {what}")

    monkeypatch.setattr(settings, "mistake", fail)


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
def nobody_came_yet(monkeypatch: pytest.MonkeyPatch) -> None:
    """Who came today is remembered for the whole process, and ids repeat between tests."""
    monkeypatch.setattr(day_visits, "TODAY", day_visits.Today())


@pytest.fixture(autouse=True)
def no_runs_left() -> None:
    """No repeating broadcast is «being sent» when a test starts: ids repeat between tests, so a
    run another test left would block this one's broadcast."""
    repeat_runner.RUNNING.clear()


@pytest.fixture(autouse=True)
def no_cooldown(monkeypatch: pytest.MonkeyPatch) -> None:
    """Tests press buttons faster than any person; the cooldown has tests of its own."""
    throttle.reset()
    suspicion.reset()
    monkeypatch.setattr(throttle, "COOLDOWN_SECONDS", 0.0)


@pytest.fixture(scope="session")
def db_templates(tmp_path_factory: pytest.TempPathFactory) -> tuple[Path, Path]:
    return db_template.build(tmp_path_factory.mktemp("db"))


@pytest.fixture
async def engine(
    request: pytest.FixtureRequest, db_templates: tuple[Path, Path]
) -> AsyncIterator[AsyncEngine]:
    """The schema, or the seeded catalog when the test also takes `sessionmaker`: a copy, on the
    production engine. Each session has a connection of its own: on a shared one, a background
    job closing its session rolled back what a request had not committed yet."""
    seeded = "sessionmaker" in request.fixturenames
    file = db_template.copy_of(db_templates[seeded])
    engine = make_engine(f"sqlite+aiosqlite:///{file.as_posix()}")
    event.listen(engine.sync_engine, "connect", _patient)
    event.listen(engine.sync_engine, "connect", _loose)
    if seeded:
        await db_template.now_in_settings(engine)
    yield engine
    await translate.drain()  # background jobs still use the engine: end them before closing it
    await day_visits.drain()
    await engine.dispose()
    file.unlink()


@pytest.fixture
def sessionmaker(engine: AsyncEngine) -> async_sessionmaker:
    return make_sessionmaker(engine)  # `engine` is a copy of the seeded catalog


@pytest.fixture
async def uow(sessionmaker: async_sessionmaker) -> AsyncIterator[Uow]:
    async with sessionmaker() as session:
        yield Uow(session)


def _patient(dbapi_conn: Any, _record: Any) -> None:
    dbapi_conn.execute(f"PRAGMA busy_timeout={SLOW_MACHINE * 1000}")
    # A test's file never outlives a power cut: no syncs to the disk, the locks stay as they are.
    dbapi_conn.execute("PRAGMA synchronous=OFF")


def _loose(dbapi_conn: Any, _record: Any) -> None:
    # Many tests add rows whose user or play does not exist; `filedb` checks the foreign keys.
    dbapi_conn.execute("PRAGMA foreign_keys=OFF")


@pytest.fixture
async def filedb(
    tmp_path: Path, db_templates: tuple[Path, Path]
) -> AsyncIterator[async_sessionmaker]:
    """The production engine (make_engine: a file SQLite in WAL mode) with the demo catalog:
    for races between sessions. Unlike `engine`, it checks the foreign keys."""
    file = shutil.copyfile(db_templates[1], tmp_path / "file.db")
    engine = make_engine(f"sqlite+aiosqlite:///{file.as_posix()}")
    # A loaded CI machine can hold a write for longer than SQLite's 5 seconds: wait, do not fail.
    event.listen(engine.sync_engine, "connect", _patient)
    await db_template.now_in_settings(engine)
    yield make_sessionmaker(engine)
    await translate.drain()  # as in `engine`: jobs end before the connections are closed
    await day_visits.drain()
    await engine.dispose()


@pytest.fixture
def sentry_events(monkeypatch: pytest.MonkeyPatch) -> Iterator[Capture]:
    """Sentry on, its events kept here instead of sent (tests/sentry_capture.py); off again after the test."""
    yield from capturing(monkeypatch)


@pytest.fixture
def analytics_events(monkeypatch: pytest.MonkeyPatch) -> Iterator[Recorder]:
    """Analytics on, its events kept here instead of sent (tests/analytics_capture.py); off again after the test."""
    yield from recording(monkeypatch)


@pytest.fixture
def fixed_starter_draw(monkeypatch: pytest.MonkeyPatch) -> None:
    """A predictable draw for tests of plan storage, delivery, and concurrency."""
    from shop_bot.services import video_starter

    monkeypatch.setattr(video_starter, "shuffle", lambda links: None)
