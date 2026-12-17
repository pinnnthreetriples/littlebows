"""x3pingmessage: `newbie_pings` gets `message_id` and `on_site`; the rows there keep everything
and get none; the downgrade drops the two columns and keeps the rows."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI

BEFORE, THIS = "x2videomore", "x3pingmessage"
ROW = (1, "no_luck", "done", "2026-12-01 12:05:00.000000")


def _config(db: Path) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db}")
    return config


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


def _columns(db: Path) -> list[str]:
    return [row[1] for row in _rows(db, "PRAGMA table_info(newbie_pings)")]


async def test_the_columns_come_and_go_and_the_rows_stay(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    config = _config(db)
    await asyncio.to_thread(command.upgrade, config, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (1, 'a', 0)")
        conn.execute(
            "INSERT INTO newbie_pings (user_id, kind, status, sent_at) VALUES (?, ?, ?, ?)", ROW
        )
    await asyncio.to_thread(command.upgrade, config, THIS)
    assert _columns(db)[-2:] == ["message_id", "on_site"]
    old = "SELECT user_id, kind, status, sent_at FROM newbie_pings"
    assert _rows(db, old) == [ROW]
    assert _rows(db, "SELECT message_id, on_site FROM newbie_pings") == [(None, 0)]
    await asyncio.to_thread(command.upgrade, config, "head")
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert "message_id" not in _columns(db) and "on_site" not in _columns(db)
    assert _rows(db, old) == [ROW]
    assert _rows(db, "PRAGMA foreign_key_list(newbie_pings)")  # the link to users stays
    await asyncio.to_thread(command.upgrade, config, THIS)
    assert _columns(db)[-2:] == ["message_id", "on_site"]
