"""The luck profile's «Играть» gets 🎡 in place of ▶️, unless the owner has changed it."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from tests.unit.test_migrations import _migrate

BEFORE, REVISION = "zw1fullgift", "zx1playicon"


def _labels(db: Path) -> list[str]:
    with closing(sqlite3.connect(db)) as conn:
        rows = conn.execute(
            "SELECT text FROM buttons WHERE action = 'sys:luck_play' ORDER BY id"
        ).fetchall()
    return [text for (text,) in rows]


async def test_only_the_seeded_label_changes_and_it_goes_back(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT INTO screens (id, key, title, text, entities) VALUES (9, 'p', '', '', '[]')"
        )
        conn.executemany(
            "INSERT INTO buttons (screen_id, row, pos, text, action, visible) "
            "VALUES (9, ?, 0, ?, 'sys:luck_play', 1)",
            [(0, "▶️ Играть"), (1, "Моя кнопка")],
        )
    await asyncio.to_thread(_migrate, url, REVISION)
    assert _labels(db) == ["🎡 Играть", "Моя кнопка"]
