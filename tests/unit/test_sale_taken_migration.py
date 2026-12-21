"""zc1saletaken: the offers already there learn which chests they sold (`taken`, bit n: chest n)
from what they hold; nothing else changes."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI

BEFORE, THIS = "zc0ownerfinal", "zc1saletaken"
# play, state, chest, bought → taken
ROWS = [(1, "done", 1, 3, 7), (2, "rest", 2, 1, 4), (3, "done", None, 0, 0), (4, "done", 0, 1, 1)]


def _config(db: Path) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db}")
    return config


async def test_the_offers_there_keep_what_they_sold(tmp_path: Path) -> None:
    db = tmp_path / "bot.db"
    await asyncio.to_thread(command.upgrade, _config(db), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.executemany(
            "INSERT INTO sale_chests (play_id, user_id, percent, price, unit, state, chest, bought,"
            " paid, created_at) VALUES (?, 1, 25, 80, 60, ?, ?, ?, 0, '2026-12-21 10:00:00')",
            [row[:4] for row in ROWS],
        )
    await asyncio.to_thread(command.upgrade, _config(db), THIS)
    with closing(sqlite3.connect(db)) as conn:
        got = conn.execute(
            "SELECT play_id, state, chest, bought, taken FROM sale_chests ORDER BY play_id"
        ).fetchall()
    assert got == ROWS
    await asyncio.to_thread(command.downgrade, _config(db), BEFORE)
    with closing(sqlite3.connect(db)) as conn:
        columns = [c[1] for c in conn.execute("PRAGMA table_info(sale_chests)")]
    assert "taken" not in columns and "chest" in columns
