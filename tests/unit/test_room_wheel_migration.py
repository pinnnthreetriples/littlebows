"""x7roomwheel: `room_sectors` comes with exactly the wheel the code had before (so a spin draws
the same after the upgrade), the spins already made stay as they are, and the downgrade takes the
table away and keeps the spins."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services.seed_wallet import ROOM_SECTORS

BEFORE, THIS = "x6gamekeys", "x7roomwheel"
# The table room.py held in code until this migration: (id, stars, weight).
OLD_TABLE = [
    (1, 100, 1),
    (2, 0, 30),
    (3, 5, 25),
    (4, 20, 10),
    (5, 2, 30),
    (6, 30, 6),
    (7, 10, 15),
    (8, 50, 3),
]
SPINS = "SELECT id, user_id, request_id, prize_id, stars FROM room_spins"


def _config(db: Path) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db}")
    return config


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


def _seed(db: Path) -> None:
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (77, 'a', 0)")
        conn.execute(
            "INSERT INTO room_spins (user_id, request_id, prize_id, stars) VALUES (77, 'r1', 8, 50)"
        )


async def test_the_wheel_comes_as_it_was_and_the_spins_stay(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    config = _config(db)
    await asyncio.to_thread(command.upgrade, config, BEFORE)
    _seed(db)
    spins = _rows(db, SPINS)
    await asyncio.to_thread(command.upgrade, config, THIS)
    assert _rows(db, "SELECT id, stars, weight FROM room_sectors ORDER BY id") == OLD_TABLE
    assert _rows(db, SPINS) == spins
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert _rows(db, "SELECT name FROM sqlite_master WHERE name = 'room_sectors'") == []
    assert _rows(db, SPINS) == spins


def test_a_new_base_is_seeded_with_eight_room_sectors() -> None:
    assert len(ROOM_SECTORS) == 8
    assert all(stars > 0 and weight > 0 for stars, weight in ROOM_SECTORS)
