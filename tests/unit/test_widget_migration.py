"""The video card's migration on a copy of a database that is already in use: only additions, the
owner's own screens untouched, and the code before it still runs on the new tables (spec, test 14)."""

import asyncio
import shutil
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy.ext.asyncio import create_async_engine

from shop_bot.db.migrate import ALEMBIC_INI, upgrade
from shop_bot.db.session import make_sessionmaker
from shop_bot.services.seed import seed
from tests.unit.test_migrations import _up

BEFORE = "s2supportscreen"  # the head before this migration


def _url(db: Path) -> str:
    return f"sqlite+aiosqlite:///{db}"


def _rows(db: Path, sql: str, *args: object) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql, args).fetchall()


def _screen_buttons(db: Path, key: str) -> list[tuple]:
    sql = (
        "SELECT b.text, b.action FROM buttons b JOIN screens s ON s.id = b.screen_id "
        'WHERE s."key" = ? ORDER BY b.row, b.pos'
    )
    return _rows(db, sql, key)


async def _production_copy(tmp_path: Path) -> Path:
    """A database as it was before: a buyer with an invoice, and a screen the owner made."""
    old = tmp_path / "production.db"
    await _up(_url(old), BEFORE)
    with closing(sqlite3.connect(old)) as conn, conn:
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (1001, 'Тест', 0)")
        conn.execute(
            "INSERT INTO invoices (user_id, kind, item, method, status, cents, stars) "
            "VALUES (1001, 'video', 5, 'stars', 'pending', 500, 400)"
        )
        conn.execute(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES ('video_widget_help', 'Моё', 'Свой текст', '[]', '{}')"
        )
    copy = tmp_path / "copy.db"
    shutil.copy(old, copy)
    return copy


async def test_the_migration_only_adds_and_leaves_the_owners_data_alone(tmp_path: Path) -> None:
    db = await _production_copy(tmp_path)
    await upgrade(_url(db))
    tables = {row[0] for row in _rows(db, "SELECT name FROM sqlite_master WHERE type = 'table'")}
    assert "video_widget_cards" in tables
    columns = [row[1] for row in _rows(db, "PRAGMA table_info(users)")]
    assert "video_ui" in columns
    assert _rows(db, "SELECT id, first_name, video_ui FROM users") == [(1001, "Тест", None)]
    assert _rows(db, "SELECT stars, status FROM invoices") == [(400, "pending")]
    assert _screen_buttons(db, "video_widget") == [
        ("Обычный экран", "sys:widget_classic"),
        ("В меню", "sys:widget_menu"),
    ]
    # the owner's own screen with that name stays as it is: no button is forced onto it
    assert _rows(db, "SELECT text FROM screens WHERE \"key\" = 'video_widget_help'") == [
        ("Свой текст",)
    ]
    assert _screen_buttons(db, "video_widget_help") == []


async def test_running_the_migration_and_the_seed_again_changes_nothing(tmp_path: Path) -> None:
    db = await _production_copy(tmp_path)
    await upgrade(_url(db))
    await upgrade(_url(db))
    engine = create_async_engine(_url(db))
    maker = make_sessionmaker(engine)
    for _ in range(2):
        async with maker() as session:
            await seed(session)
    await engine.dispose()
    assert _rows(db, 'SELECT COUNT(*) FROM screens WHERE "key" = ?', "video_widget") == [(1,)]
    assert len(_screen_buttons(db, "video_widget")) == 2
    assert _screen_buttons(db, "video_widget_help") == []  # still the owner's, never filled in


async def test_the_code_before_this_change_still_runs_on_the_new_database(tmp_path: Path) -> None:
    db = await _production_copy(tmp_path)
    await upgrade(_url(db))
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("PRAGMA foreign_keys = ON")
        # an insert with the columns the old code knows: the new one is nullable
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (1002, 'Другой', 0)")
        conn.execute(
            "INSERT INTO video_widget_cards (user_id, chat_id, message_id, lang, template_version,"
            " status, rev, count, invoice_id) VALUES (1001, 1001, 5, 'ru', 1, 'active', 1, 5, 1)"
        )
        # deleting what the old code deletes is not blocked by a card
        conn.execute("DELETE FROM invoices")
        assert conn.execute("SELECT invoice_id FROM video_widget_cards").fetchall() == [(None,)]
        conn.execute("DELETE FROM users WHERE id = 1001")
        assert conn.execute("SELECT COUNT(*) FROM video_widget_cards").fetchone() == (0,)


async def test_a_downgrade_removes_what_the_upgrade_added(tmp_path: Path) -> None:
    db = await _production_copy(tmp_path)
    await upgrade(_url(db))
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", _url(db))
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    tables = {row[0] for row in _rows(db, "SELECT name FROM sqlite_master WHERE type = 'table'")}
    assert "video_widget_cards" not in tables
    assert "video_ui" not in [row[1] for row in _rows(db, "PRAGMA table_info(users)")]
