import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy import create_engine

from shop_bot.db.base import Base
from shop_bot.db.migrate import ALEMBIC_INI, upgrade


async def test_migrations_match_models(tmp_path: Path) -> None:
    db = tmp_path / "migrated.db"
    await upgrade(f"sqlite+aiosqlite:///{db}")
    engine = create_engine(f"sqlite:///{db}")
    with engine.connect() as conn:
        diff = compare_metadata(MigrationContext.configure(conn), Base.metadata)
    engine.dispose()
    assert diff == []


def _migrate(url: str, revision: str) -> None:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    command.upgrade(config, revision)


async def test_stars_button_lands_under_cryptobot(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    await asyncio.to_thread(_migrate, f"sqlite+aiosqlite:///{db}", "0cffcff0e1a9")
    old = ["sys:topup_crypto", "sys:topup_cryptobot", "sys:topup_sbp", "sys:profile"]
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT INTO screens (id, key, title, text, entities) VALUES (7, 'topup', '', '', '[]')"
        )
        conn.executemany(
            "INSERT INTO buttons (screen_id, row, pos, text, action, visible) VALUES (7, ?, 0, 'b', ?, 1)",
            list(enumerate(old)),
        )
    for _ in range(2):  # a second run changes nothing
        await asyncio.to_thread(_migrate, f"sqlite+aiosqlite:///{db}", "e7a3c91d4b58")
    with closing(sqlite3.connect(db)) as conn:
        rows = conn.execute(
            "SELECT action FROM buttons WHERE screen_id = 7 ORDER BY row"
        ).fetchall()
    assert [r[0] for r in rows] == [*old[:2], "sys:topup_stars", *old[2:]]


def _topup_screen(db: Path, actions: list[str]) -> None:
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT INTO screens (id, key, title, text, entities) VALUES (7, 'topup', '', '', '[]')"
        )
        conn.executemany(
            "INSERT INTO buttons (screen_id, row, pos, text, action, visible) VALUES (7, ?, 0, 'b', ?, 1)",
            list(enumerate(actions)),
        )


def _actions(db: Path) -> list[str]:
    with closing(sqlite3.connect(db)) as conn:
        rows = conn.execute(
            "SELECT action FROM buttons WHERE screen_id = 7 ORDER BY row"
        ).fetchall()
    return [r[0] for r in rows]


async def test_orbchain_button_is_removed_by_action(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, "e7a3c91d4b58")
    old = ["sys:topup_crypto", "sys:topup_cryptobot", "sys:topup_stars", "sys:profile"]
    _topup_screen(db, old)
    with closing(sqlite3.connect(db)) as conn, conn:  # old history and the switch stay
        conn.execute(
            "INSERT INTO topups (user_id, method, amount_cents, status) VALUES (5, 'crypto', 500, 'failed')"
        )
    await upgrade(url)
    await upgrade(url)  # a second run changes nothing
    assert _actions(db) == old[1:]
    with closing(sqlite3.connect(db)) as conn:
        assert conn.execute("SELECT method, status FROM topups").fetchall() == [
            ("crypto", "failed")
        ]
        rows = conn.execute("SELECT row FROM buttons WHERE screen_id = 7 ORDER BY row").fetchall()
    assert [r[0] for r in rows] == [0, 1, 2]


async def test_orbchain_button_downgrade_puts_it_back_on_top(tmp_path: Path) -> None:
    db = tmp_path / "new.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, "e7a3c91d4b58")
    _topup_screen(db, ["sys:topup_cryptobot", "sys:profile"])
    await upgrade(url)
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, "e7a3c91d4b58")
    assert _actions(db) == ["sys:topup_crypto", "sys:topup_cryptobot", "sys:profile"]
