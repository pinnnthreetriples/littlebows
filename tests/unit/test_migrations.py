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
    await upgrade(f"sqlite+aiosqlite:///{db}")
    await upgrade(f"sqlite+aiosqlite:///{db}")  # a second run changes nothing
    with closing(sqlite3.connect(db)) as conn:
        rows = conn.execute(
            "SELECT action FROM buttons WHERE screen_id = 7 ORDER BY row"
        ).fetchall()
    assert [r[0] for r in rows] == [*old[:2], "sys:topup_stars", *old[2:]]
