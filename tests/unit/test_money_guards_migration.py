"""The migration of the triggers that guard the money, up and down on a database that has data."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from tests.unit.test_migrations import _migrate

BEFORE, REVISION = "zg1adminalerts", "zh1moneyguards"


async def test_the_guards_come_and_go_and_no_row_is_touched(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)

    def dump() -> list[str]:
        with closing(sqlite3.connect(db)) as conn:
            return [line for line in conn.iterdump() if "alembic_version" not in line]

    with closing(sqlite3.connect(db)) as conn, conn:
        conn.executemany(
            "INSERT INTO users (id, first_name, blocked, game_stars, game_stars_out)"
            " VALUES (?, 'a', 0, ?, ?)",
            [(1, 60, 60), (2, -5, 3)],  # the second breaks both rules already
        )
        conn.execute("INSERT INTO star_moves (user_id, amount, kind) VALUES (1, 60, 'win')")
    before = dump()

    await asyncio.to_thread(_migrate, url, REVISION)
    added = [line for line in dump() if line not in before]
    assert len(added) == 8 and all(line.startswith("CREATE TRIGGER ") for line in added)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("UPDATE users SET first_name = 'b', blocked = 1 WHERE id = 2")
        with pytest.raises(sqlite3.IntegrityError, match="a balance below zero"):
            conn.execute("UPDATE users SET game_stars = -4 WHERE id = 2")
        with pytest.raises(sqlite3.IntegrityError, match="star_moves are never deleted"):
            conn.execute("DELETE FROM star_moves")
        conn.execute("UPDATE users SET game_stars = 3 WHERE id = 2")  # and it can be put right
        conn.execute("UPDATE users SET first_name = 'a', blocked = 0 WHERE id = 2")

    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("UPDATE users SET game_stars = -5 WHERE id = 2")  # refused no more
    assert dump() == before
