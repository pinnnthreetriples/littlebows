"""The migration to admins added in the bot: a new table, `users.banned` off for everybody."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from tests.unit.test_migrations import _migrate

BEFORE = "d8f3a1c6e425"
REVISION = "e5c9b3a7d124"


async def test_existing_users_are_not_blocked_and_nothing_is_lost(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (7, 'Аня', 1)")
        before = conn.execute("SELECT id, first_name, blocked, game_tries FROM users").fetchall()
    await asyncio.to_thread(_migrate, url, REVISION)
    with closing(sqlite3.connect(db)) as conn:
        after = conn.execute("SELECT id, first_name, blocked, game_tries, banned FROM users")
        assert [row[:4] for row in after.fetchall()] == before
        assert conn.execute("SELECT banned FROM users").fetchall() == [(0,)]
        assert conn.execute("SELECT count(*) FROM admins").fetchone() == (0,)
