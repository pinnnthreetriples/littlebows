"""z9starsout adds only `users.game_stars_out`: the balance a player has at that moment stays
theirs to take out, and the downgrade drops the column."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from tests.unit.test_migrations import _migrate

BEFORE, THIS = "z8peekrecut", "z9starsout"


def _url(db: Path) -> str:
    return f"sqlite+aiosqlite:///{db}"


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


async def _before(tmp_path: Path) -> Path:
    db = tmp_path / "prod.db"
    await asyncio.to_thread(_migrate, _url(db), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT INTO users (id, first_name, blocked, game_stars) VALUES (5, '', 0, 40), (6, '', 0, 0)"
        )
    return db


async def test_the_balance_there_is_stays_to_take_out(tmp_path: Path) -> None:
    db = await _before(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    await asyncio.to_thread(_migrate, _url(db), THIS)  # a second run changes nothing
    assert _rows(db, "SELECT id, game_stars, game_stars_out FROM users ORDER BY id") == [
        (5, 40, 40),
        (6, 0, 0),
    ]


async def test_downgrade_drops_the_column(tmp_path: Path) -> None:
    db = await _before(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", _url(db))
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert _rows(db, "SELECT id, game_stars FROM users ORDER BY id") == [(5, 40), (6, 0)]
    assert "game_stars_out" not in [name for _, name, *_ in _rows(db, "PRAGMA table_info(users)")]
