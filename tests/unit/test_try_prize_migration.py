import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from tests.unit.test_migrations import _migrate

BEFORE = "f1b7c3d9a246"
AFTER = "a3e6c9d1f457"


async def test_old_prizes_and_plays_give_no_tries(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (1, 'a', 0)")
        conn.execute("DELETE FROM game_prizes")
        conn.execute(
            "INSERT INTO game_prizes (id, tier_id, videos_count, weight) VALUES (500, 1, 3, 7)"
        )
        conn.execute(
            "INSERT INTO game_plays (user_id, game_id, tier_id, free, request_id, "
            "result, videos_count) VALUES (1, 1, 1, 1, 'r1', '{}', 3)"
        )
    await asyncio.to_thread(_migrate, url, AFTER)
    await asyncio.to_thread(_migrate, url, AFTER)  # a second run changes nothing
    with closing(sqlite3.connect(db)) as conn:
        prize = conn.execute("SELECT videos_count, weight, tries_count FROM game_prizes").fetchall()
        play = conn.execute("SELECT videos_count, tries_count FROM game_plays").fetchall()
    assert prize == [(3, 7, 0)] and play == [(3, 0)]
