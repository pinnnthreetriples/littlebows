"""y1newbiechests: adds the table of the newbie's chests and changes nothing else; the downgrade
takes it away."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI

BEFORE, THIS = "y4typograph", "y1newbiechests"
TABLE = "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'newbie_chests'"


def _config(db: Path) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db}")
    return config


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


async def test_the_table_comes_and_goes(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    config = _config(db)
    await asyncio.to_thread(command.upgrade, config, BEFORE)
    tables = _rows(db, "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    await asyncio.to_thread(command.upgrade, config, THIS)
    assert _rows(db, TABLE) == [("newbie_chests",)]
    columns = [row[1] for row in _rows(db, "PRAGMA table_info(newbie_chests)")]
    assert columns == [
        "play_id",
        "user_id",
        "price",
        "outcome",
        "chest",
        "paid",
        "created_at",
        "settled_at",
    ]
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert _rows(db, TABLE) == []
    assert _rows(db, "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name") == tables
