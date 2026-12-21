"""zb9nojackpot: the jackpot's tables, column and settings go; the plays stay."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI

BEFORE, THIS = "zb8room8", "zb9nojackpot"


def _read(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


async def test_the_jackpot_goes_and_comes_back_empty(tmp_path: Path) -> None:
    db = tmp_path / "jackpot.db"
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db}")
    await asyncio.to_thread(command.upgrade, config, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO settings (key, value) VALUES ('jackpot_enabled', '0')")
        conn.execute("INSERT INTO settings (key, value) VALUES ('stoploss_enabled', '0')")
    tables = "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'jackpot%'"
    await asyncio.to_thread(command.upgrade, config, THIS)
    assert _read(db, tables) == []
    assert "jackpot" not in [c[1] for c in _read(db, "PRAGMA table_info(game_plays)")]
    assert _read(db, "SELECT key FROM settings WHERE key LIKE '%enabled'") == [
        ("stoploss_enabled",)
    ]
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert sorted(_read(db, tables)) == [("jackpot_hits",), ("jackpots",)]
