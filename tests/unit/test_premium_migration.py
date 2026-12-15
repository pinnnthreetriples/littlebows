"""u4premium: three tables, the indexes that keep one live copy per buyer, two screens. Adds only."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services import seed_data
from tests.unit.test_migrations import _migrate
from tests.unit.ty_history import before

BEFORE, REVISION = "u3videoroles", "u4premium"
TABLES = ("premium_offers", "premium_purchases", "premium_waiters")
KEYS = ("premium_bought", "premium_oversold")
OWNER_SCREEN = (
    'INSERT INTO screens ("key", title, text, entities, texts)'
    " VALUES ('{}', '{}', '{}', '[]', '{{}}')"
)


def _url(db: Path) -> str:
    return f"sqlite+aiosqlite:///{db}"


def _config(db: Path) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", _url(db))
    return config


def _rows(db: Path, sql: str, *args: object) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql, args).fetchall()


def _tables(db: Path) -> set[str]:
    return {name for (name,) in _rows(db, "SELECT name FROM sqlite_master WHERE type = 'table'")}


def _screens(db: Path) -> dict[str, tuple]:
    """key -> (title, text, ((button text, action, style), ...)) of the premium screens."""
    found: dict[str, tuple] = {}
    for key, title, text in _rows(
        db, 'SELECT "key", title, text FROM screens WHERE "key" LIKE \'premium_%\' ORDER BY id'
    ):
        buttons = _rows(
            db,
            "SELECT text, action, style FROM buttons WHERE screen_id ="
            ' (SELECT id FROM screens WHERE "key" = ?) ORDER BY row, pos',
            key,
        )
        found[key] = (title, text, tuple(buttons))
    return found


async def _seeded_db(tmp_path: Path) -> Path:
    """A database of the previous version that already has its screens."""
    db = tmp_path / "prod.db"
    await asyncio.to_thread(_migrate, _url(db), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(OWNER_SCREEN.format("main", "Главное меню", "Привет"))
    return db


async def test_it_adds_the_tables_and_the_two_screens_as_the_seed_has_them(tmp_path: Path) -> None:
    db = await _seeded_db(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    assert set(TABLES) <= _tables(db)
    found = _screens(db)
    assert set(found) == set(KEYS)
    for key in KEYS:
        spec = seed_data.SCREENS[key]
        buttons = tuple(
            (before(b["text"]), b["action"], b.get("style")) for row in spec["rows"] for b in row
        )
        assert found[key] == (spec["title"], before(spec["text"]), buttons)


async def test_a_second_run_and_a_downgrade_leave_nothing_behind_and_change_nothing(
    tmp_path: Path,
) -> None:
    db = await _seeded_db(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    first = _screens(db)
    await asyncio.to_thread(command.stamp, _config(db), BEFORE)
    await asyncio.to_thread(_migrate, _url(db), REVISION)  # the body runs again
    assert _screens(db) == first
    await asyncio.to_thread(command.downgrade, _config(db), "-1")
    assert not set(TABLES) & _tables(db) and _screens(db) == {}
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    assert set(TABLES) <= _tables(db) and set(_screens(db)) == set(KEYS)


async def test_a_screen_that_already_exists_is_not_overwritten(tmp_path: Path) -> None:
    db = await _seeded_db(tmp_path)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(OWNER_SCREEN.format("premium_bought", "Моё", "Мой текст"))
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    assert _screens(db)["premium_bought"] == ("Моё", "Мой текст", ())
    assert "premium_oversold" in _screens(db)


async def test_a_fresh_database_is_left_to_the_seed(tmp_path: Path) -> None:
    db = tmp_path / "fresh.db"
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    assert set(TABLES) <= _tables(db) and _screens(db) == {}


def _enter(conn: sqlite3.Connection) -> None:
    conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (1, 'a', 0), (2, 'b', 0)")
    conn.execute("INSERT INTO video_links (id, url, channel_role) VALUES (1, 'u1', 'premium')")
    conn.execute(
        "INSERT INTO premium_offers (id, link_id, name, description) VALUES (1, 1, 'n', 'd')"
    )


async def test_the_indexes_allow_one_live_copy_per_buyer_and_many_closed_ones(
    tmp_path: Path,
) -> None:
    db = await _seeded_db(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    insert = "INSERT INTO premium_purchases (offer_id, user_id, status) VALUES (1, ?, ?)"
    with closing(sqlite3.connect(db)) as conn, conn:
        _enter(conn)
        for buyer, status in ((1, "released"), (1, "released"), (1, "refund_due"), (1, "held")):
            conn.execute(insert, (buyer, status))
        conn.execute(insert, (2, "sold"))
    for status in ("held", "sold"):
        with closing(sqlite3.connect(db)) as conn, pytest.raises(sqlite3.IntegrityError):
            conn.execute(insert, (1, status))
    waiter = "INSERT INTO premium_waiters (offer_id, user_id) VALUES (?, 1)"
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(waiter, (None,))
        conn.execute(waiter, (1,))
    with closing(sqlite3.connect(db)) as conn, pytest.raises(sqlite3.IntegrityError):
        conn.execute(waiter, (None,))
