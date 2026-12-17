"""u5premiumscreens: two media columns on the offers and the six screens of the buyer. Adds only."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services import seed_data
from tests.unit.test_migrations import _migrate
from tests.unit.ty_history import before

BEFORE, REVISION = "u4premium", "u5premiumscreens"
COLUMNS = {"media_spoiler", "media_caption_above"}
KEYS = (
    "premium_list",
    "premium_card",
    "premium_sold_out",
    "premium_owned",
    "premium_undelivered",
    "premium_duplicate",
)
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


def _columns(db: Path) -> set[str]:
    return {name for _, name, *_ in _rows(db, "PRAGMA table_info(premium_offers)")}


def _screens(db: Path) -> dict[str, tuple]:
    """key -> (title, text, ((button text, action, style, icon), ...)) of the buyer's screens."""
    found: dict[str, tuple] = {}
    for key in KEYS:
        head = _rows(db, 'SELECT title, text FROM screens WHERE "key" = ?', key)
        if head:
            buttons = _rows(
                db,
                "SELECT text, action, style, icon_emoji_id FROM buttons WHERE screen_id ="
                ' (SELECT id FROM screens WHERE "key" = ?) ORDER BY row, pos',
                key,
            )
            found[key] = (*head[0], tuple(buttons))
    return found


async def _seeded_db(tmp_path: Path) -> Path:
    """A database of the previous version that already has its screens."""
    db = tmp_path / "prod.db"
    await asyncio.to_thread(_migrate, _url(db), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(OWNER_SCREEN.format("main", "Главное меню", "Привет"))
    return db


async def test_it_adds_the_columns_and_the_screens_exactly_as_the_seed_has_them(
    tmp_path: Path,
) -> None:
    db = await _seeded_db(tmp_path)
    assert not COLUMNS & _columns(db)
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    assert COLUMNS <= _columns(db)
    found = _screens(db)
    assert set(found) == set(KEYS)
    for key in KEYS:
        spec = seed_data.SCREENS[key]
        buttons = tuple(
            (before(b["text"]), b["action"], b.get("style"), b.get("icon"))
            for row in spec["rows"]
            for b in row
        )
        assert found[key] == (spec["title"], before(spec["text"]), buttons)


async def test_a_second_run_and_a_downgrade_with_data_leave_nothing_behind(tmp_path: Path) -> None:
    db = await _seeded_db(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    first = _screens(db)
    await asyncio.to_thread(command.stamp, _config(db), BEFORE)
    await asyncio.to_thread(_migrate, _url(db), REVISION)  # the body runs again
    assert _screens(db) == first
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (1, 'a', 0)")
        conn.execute("INSERT INTO video_links (id, url, channel_role) VALUES (1, 'u', 'premium')")
        conn.execute(
            "INSERT INTO premium_offers (id, link_id, name, description, media_spoiler)"
            " VALUES (1, 1, 'n', 'd', 1)"
        )
        conn.execute(
            "INSERT INTO premium_purchases (offer_id, user_id, status) VALUES (1, 1, 'sold')"
        )
    await asyncio.to_thread(command.downgrade, _config(db), "-1")
    assert not COLUMNS & _columns(db) and _screens(db) == {}
    assert _rows(db, "SELECT name, stock_total FROM premium_offers") == [("n", 0)]
    assert _rows(db, "SELECT status FROM premium_purchases") == [("sold",)]
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    assert COLUMNS <= _columns(db) and set(_screens(db)) == set(KEYS)
    assert _rows(db, "SELECT media_spoiler, media_caption_above FROM premium_offers") == [(0, 0)]


async def test_a_screen_the_owner_made_or_edited_is_not_overwritten(tmp_path: Path) -> None:
    db = await _seeded_db(tmp_path)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(OWNER_SCREEN.format("premium_card", "Моё", "Мой текст"))
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    found = _screens(db)
    assert found["premium_card"] == ("Моё", "Мой текст", ())
    assert set(found) == set(KEYS)


async def test_a_fresh_database_gets_the_columns_and_leaves_the_screens_to_the_seed(
    tmp_path: Path,
) -> None:
    db = tmp_path / "fresh.db"
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    assert COLUMNS <= _columns(db) and _screens(db) == {}
