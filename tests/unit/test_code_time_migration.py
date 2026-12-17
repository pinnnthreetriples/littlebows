"""x4codetime: `web_access` gets `code_at`; the rows there keep everything and get NULL (their
codes stop working); the downgrade drops the column and keeps the rows."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI

BEFORE, THIS = "x3pingmessage", "x4codetime"
ROW = (1, "f" * 64, 3)


def _config(db: Path) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db}")
    return config


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


def _columns(db: Path) -> list[str]:
    return [row[1] for row in _rows(db, "PRAGMA table_info(web_access)")]


async def test_the_column_comes_and_goes_and_the_rows_stay(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    config = _config(db)
    await asyncio.to_thread(command.upgrade, config, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (1, 'a', 0)")
        conn.execute("INSERT INTO web_access (user_id, code_hash, version) VALUES (?, ?, ?)", ROW)
    await asyncio.to_thread(command.upgrade, config, THIS)
    assert _columns(db)[-1] == "code_at"
    old = "SELECT user_id, code_hash, version FROM web_access"
    assert _rows(db, old) == [ROW]
    assert _rows(db, "SELECT code_at FROM web_access") == [(None,)]
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert "code_at" not in _columns(db)
    assert _rows(db, old) == [ROW]
    assert _rows(db, "PRAGMA index_list(web_access)")  # the code's unique index stays
