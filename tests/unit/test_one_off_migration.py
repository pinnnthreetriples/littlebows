"""z2oneoff: the table `one_off_broadcasts` comes and goes; nothing else changes."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI

BEFORE, THIS = "z1gamesoon", "z2oneoff"


def _tables(db: Path) -> dict[str, str]:
    with closing(sqlite3.connect(db)) as conn:
        return dict(conn.execute("SELECT name, sql FROM sqlite_master WHERE type = 'table'"))


async def test_the_table_comes_and_goes_and_the_rest_stays(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db}")
    await asyncio.to_thread(command.upgrade, config, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (77, 'a', 0)")
    before = _tables(db)
    await asyncio.to_thread(command.upgrade, config, THIS)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT INTO one_off_broadcasts (chat_id, message_id, draft, cursor, delivered,"
            " blocked, failed, created_at) VALUES (1, 2, '{}', 3, 0, 0, 0, '2026-12-17 10:00:00')"
        )
    after = _tables(db)
    assert after.pop("one_off_broadcasts") and after == before
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert _tables(db) == before
    with closing(sqlite3.connect(db)) as conn:
        assert conn.execute("SELECT id, first_name FROM users").fetchall() == [(77, "a")]
