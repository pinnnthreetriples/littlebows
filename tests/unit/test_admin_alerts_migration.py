"""The migration of the messages the admins do not have yet, up and down on a database that has
data."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from tests.unit.test_migrations import _migrate

BEFORE, REVISION = "zf1adminjournal", "zg1adminalerts"


async def test_the_table_comes_and_goes_and_nothing_else_is_touched(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)

    def dump() -> list[str]:
        with closing(sqlite3.connect(db)) as conn:
            return [line for line in conn.iterdump() if "alembic_version" not in line]

    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (7, 'Аня', 0)")
        conn.execute(
            "INSERT INTO payouts (user_id, amount, status, request_id) VALUES (7, 650, 'new', 'r')"
        )
    before = dump()
    await asyncio.to_thread(_migrate, url, REVISION)
    added = [line for line in dump() if line not in before]
    assert len(added) == 1 and "admin_alerts" in added[0]
    with closing(sqlite3.connect(db)) as conn, conn:
        assert conn.execute("PRAGMA foreign_key_list('admin_alerts')").fetchall() == []
        conn.execute(
            "INSERT INTO admin_alerts (created_at, next_at, text, buttons)"
            " VALUES ('2026-12-23 10:00:00', '2026-12-23 10:03:00', 'id 7', '[]')"
        )
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert dump() == before
