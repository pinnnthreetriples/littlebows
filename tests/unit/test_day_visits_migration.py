"""ze2dayvisits: the empty table `day_visits` comes with its key and goes; nothing else changes."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI

BEFORE, THIS = "ze1streakgifts", "ze2dayvisits"
TABLES = "SELECT name, sql FROM sqlite_master WHERE name NOT LIKE '%day_visits%' ORDER BY name"
ADD = "INSERT INTO day_visits (user_id, day, place, first_at) VALUES (77, '2026-12-23', ?, ?)"


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


async def test_the_table_comes_and_goes_and_the_rest_stays(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db}")
    await asyncio.to_thread(command.upgrade, config, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (77, 'a', 0)")
    tables, users = _rows(db, TABLES), _rows(db, "SELECT * FROM users")

    await asyncio.to_thread(command.upgrade, config, THIS)
    assert _rows(db, "SELECT * FROM day_visits") == []  # the days before are not known
    assert _rows(db, TABLES) == tables and _rows(db, "SELECT * FROM users") == users
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("PRAGMA foreign_keys=ON")
        conn.execute(ADD, ("bot", "2026-12-23 10:00:00"))
        conn.execute(ADD, ("game", "2026-12-23 10:00:00"))
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(ADD, ("bot", "2026-12-23 11:00:00"))
        conn.execute("DELETE FROM users WHERE id = 77")
    assert _rows(db, "SELECT * FROM day_visits") == []  # gone with the person

    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert _rows(db, TABLES) == tables
