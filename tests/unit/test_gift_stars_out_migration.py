"""zq1giftstarsout: the old gift stars can be taken out, bought ones stay to play with."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from tests.unit.test_migrations import _migrate

BEFORE, THIS = "zp1nodice", "zq1giftstarsout"


async def test_only_the_stars_nobody_bought_become_ones_to_take_out(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.executemany(
            "INSERT INTO users (id, first_name, blocked, luck_reminder, game_stars, game_stars_out)"
            " VALUES (?, '', 0, 0, ?, ?)",
            [(1, 10, 0), (2, 700, 600), (3, 50, 20), (4, 0, 0)],
        )
        conn.executemany(
            "INSERT INTO star_moves (user_id, amount, kind, created_at)"
            " VALUES (?, ?, ?, '2026-12-24 00:00:00')",
            [(1, 10, "streak"), (2, 600, "win"), (2, 100, "streak"), (3, 30, "topup")],
        )
    for _ in range(2):  # a second run changes nothing
        await asyncio.to_thread(_migrate, url, THIS)
        with closing(sqlite3.connect(db)) as conn:
            rows = conn.execute("SELECT id, game_stars, game_stars_out FROM users ORDER BY id")
            assert rows.fetchall() == [(1, 10, 10), (2, 700, 700), (3, 50, 20), (4, 0, 0)]
            assert conn.execute("SELECT count(*), sum(amount) FROM star_moves").fetchone() == (
                4,
                740,
            )
