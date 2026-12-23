"""ze2playstats: the tables of the plays' records come empty and go with the downgrade."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI

BEFORE, THIS = "zf1adminjournal", "ze2playstats"
TABLES = {
    "game_configs",
    "game_events",
    "game_keys",
    "game_refusals",
    "play_stats",
    "room_stats",
    "shop_log",
}


def _tables(db: Path) -> set[str]:
    with closing(sqlite3.connect(db)) as conn:
        rows = conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
        return {name for (name,) in rows}


async def test_the_tables_come_and_go(tmp_path: Path) -> None:
    db = tmp_path / "bot.db"
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db}")
    await asyncio.to_thread(command.upgrade, config, BEFORE)
    before = _tables(db)
    await asyncio.to_thread(command.upgrade, config, THIS)
    assert _tables(db) - before == TABLES
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert _tables(db) == before
