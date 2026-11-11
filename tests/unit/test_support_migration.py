"""Support migration preserves existing users and gives durable schema defaults."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from tests.unit.test_migrations import _migrate


async def test_support_migration_preserves_users_and_creates_complete_schema(
    tmp_path: Path,
) -> None:
    db = tmp_path / "support.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, "e8c3b5a1d742")
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (7, 'Аня', 0)")
    await asyncio.to_thread(_migrate, url, "s1supportcore")
    with closing(sqlite3.connect(db)) as conn, conn:
        assert conn.execute("SELECT first_name FROM users WHERE id=7").fetchone() == ("Аня",)
        conn.execute("INSERT INTO support_threads (user_id) VALUES (7)")
        row = conn.execute("SELECT closed, version, created_at FROM support_threads").fetchone()
        assert row is not None and row[0:2] == (0, 1) and row[2]
        tables = conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
        assert len([name for (name,) in tables if name.startswith("support_")]) == 9
