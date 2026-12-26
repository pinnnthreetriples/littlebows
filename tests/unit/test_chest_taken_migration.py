"""zu1chesttaken: the chests of the wins already there learn which of them are the player's (`taken`,
bit n: chest n) from what they hold; nothing else changes."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI

BEFORE, THIS = "zt1contacts", "zu1chesttaken"
# play, outcome, chest, rest → taken
ROWS = [
    (1, "all", None, None, 7),
    (2, "one", 2, "held", 4),
    (3, "one", 0, "taken", 7),
    (4, "one", 1, "gone", 2),
    (5, "sell", None, None, 0),
    (6, "late", 0, None, 1),
    (7, None, None, None, 0),
]


def _config(db: Path) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db}")
    return config


async def test_the_chests_there_keep_what_was_taken(tmp_path: Path) -> None:
    db = tmp_path / "bot.db"
    await asyncio.to_thread(command.upgrade, _config(db), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.executemany(
            "INSERT INTO newbie_chests (play_id, user_id, price, outcome, chest, rest, created_at)"
            " VALUES (?, 1, 120, ?, ?, ?, '2026-12-21 10:00:00')",
            [row[:4] for row in ROWS],
        )
    await asyncio.to_thread(command.upgrade, _config(db), THIS)
    with closing(sqlite3.connect(db)) as conn:
        got = conn.execute(
            "SELECT play_id, outcome, chest, rest, taken FROM newbie_chests ORDER BY play_id"
        ).fetchall()
    assert got == ROWS
    await asyncio.to_thread(command.downgrade, _config(db), BEFORE)
    with closing(sqlite3.connect(db)) as conn:
        columns = [c[1] for c in conn.execute("PRAGMA table_info(newbie_chests)")]
    assert "taken" not in columns and "chest" in columns
