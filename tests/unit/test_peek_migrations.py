"""z5videopeek and z6peekrest add only: an empty table, two empty columns; the downgrades take
them away."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI

# z5blue (the buttons' colours) stands between the two
BEFORE, BLUE, COLUMNS = "z4withdraw", "z5blue", "z6peekrest"


def _config(db: Path) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db}")
    return config


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


def _columns(db: Path, table: str) -> list[str]:
    return [row[1] for row in _rows(db, f"PRAGMA table_info({table})")]


async def test_the_table_and_the_columns_come_and_go(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    config = _config(db)
    await asyncio.to_thread(command.upgrade, config, BEFORE)
    tables = _rows(db, "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    chests = _columns(db, "newbie_chests")
    await asyncio.to_thread(command.upgrade, config, COLUMNS)
    assert _columns(db, "video_peeks")[:3] == ["link_id", "state", "token"]
    assert _columns(db, "newbie_chests") == [*chests, "rest_order_id", "rest"]
    await asyncio.to_thread(command.downgrade, config, BLUE)
    assert _columns(db, "newbie_chests") == chests
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert _rows(db, "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name") == tables
