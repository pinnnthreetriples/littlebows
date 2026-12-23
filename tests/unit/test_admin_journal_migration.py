"""The migration of the admins' journal, up and down on a database that has data."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from tests.unit.test_migrations import _migrate

BEFORE, REVISION = "ze1streakgifts", "zf1adminjournal"


async def test_the_table_comes_and_goes_and_nothing_else_is_touched(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)

    def dump() -> list[str]:
        with closing(sqlite3.connect(db)) as conn:
            return [line for line in conn.iterdump() if "alembic_version" not in line]

    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (7, 'Аня', 0)")
        conn.execute("INSERT INTO admins (user_id, added_by) VALUES (7, 42)")
        conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES ('video_min', '3')")
    before = dump()
    await asyncio.to_thread(_migrate, url, REVISION)
    with closing(sqlite3.connect(db)) as conn, conn:
        assert conn.execute("PRAGMA foreign_key_list('admin_actions')").fetchall() == []
        conn.execute(
            "INSERT INTO admin_actions (admin_id, action, target, before, after)"
            " VALUES (42, 'ban', 'id 7', '', '')"
        )
        assert conn.execute("SELECT at IS NOT NULL FROM admin_actions").fetchone() == (1,)
        conn.execute("DELETE FROM users WHERE id = 7")  # the journal holds nobody back
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (7, 'Аня', 0)")
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    with closing(sqlite3.connect(db)) as conn:
        assert "admin_actions" not in str(conn.execute("SELECT * FROM sqlite_master").fetchall())
        assert conn.execute("SELECT first_name FROM users WHERE id = 7").fetchone() == ("Аня",)
        assert conn.execute("SELECT added_by FROM admins").fetchall() == [(42,)]
    assert len(dump()) == len(before)
