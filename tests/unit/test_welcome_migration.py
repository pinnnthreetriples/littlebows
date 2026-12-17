"""u6welcome: `users.welcomed`, the «welcome» screen and the new text of «main»."""

import asyncio
import json
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services import seed_data
from tests.unit.test_migrations import _migrate

BEFORE, REVISION = "u5premiumscreens", "u6welcome"
OLD_MAIN = "Добро пожаловать! Выберите раздел в меню внизу."
NEW_MAIN = "Выберите раздел в меню внизу."
OLD_EN = "Welcome! Choose a section in the menu below."
OLD_DE = "Willkommen! Wähle unten im Menü einen Bereich."


def _url(db: Path) -> str:
    return f"sqlite+aiosqlite:///{db}"


def _config(db: Path) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", _url(db))
    return config


def _rows(db: Path, sql: str, *args: object) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql, args).fetchall()


def _main(db: Path) -> tuple[str, dict]:
    text, texts = _rows(db, "SELECT text, texts FROM screens WHERE \"key\" = 'main'")[0]
    return text, json.loads(texts)


async def _old_db(
    tmp_path: Path, text: str = OLD_MAIN, texts: dict | None = None, entities: str = "[]"
) -> Path:
    db = tmp_path / "prod.db"
    await asyncio.to_thread(_migrate, _url(db), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT INTO screens (\"key\", title, text, entities, texts) VALUES ('main', 'Главное',"
            " ?, ?, ?)",
            (text, entities, json.dumps(texts or {})),
        )
        conn.executemany(
            "INSERT INTO users (id, first_name, blocked) VALUES (?, 'a', 0)", [(1,), (2,)]
        )
    return db


async def test_every_existing_user_counts_as_welcomed(tmp_path: Path) -> None:
    db = await _old_db(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    assert _rows(db, "SELECT welcomed FROM users ORDER BY id") == [(1,), (1,)]
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (3, 'n', 0)")
    assert _rows(db, "SELECT welcomed FROM users WHERE id = 3") == [(0,)]


async def test_the_welcome_screen_is_added_exactly_as_the_seed_has_it(tmp_path: Path) -> None:
    db = await _old_db(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    await asyncio.to_thread(_migrate, _url(db), "head")  # y2wording renames the game in it
    spec = seed_data.SCREENS["welcome"]
    assert _rows(db, "SELECT title, text, texts FROM screens WHERE \"key\" = 'welcome'") == [
        (spec["title"], spec["text"], "{}")
    ]
    buttons = _rows(
        db,
        "SELECT text, action, style, icon_emoji_id FROM buttons WHERE screen_id ="
        " (SELECT id FROM screens WHERE \"key\" = 'welcome') ORDER BY row, pos",
    )
    assert buttons == [
        (b["text"], b["action"], b.get("style"), b.get("icon")) for row in spec["rows"] for b in row
    ]


async def test_an_untouched_main_text_is_renewed_with_its_stale_translations(
    tmp_path: Path,
) -> None:
    mine = {"text": "Мой привет", "entities": []}
    texts = {
        "en": {"text": OLD_EN, "entities": []},
        "de": mine,
        "fr": {"text": OLD_DE, "entities": []},  # not the shipped French: the owner's
    }
    db = await _old_db(tmp_path, texts=texts)
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    text, found = _main(db)
    assert text == NEW_MAIN
    assert found == {"de": mine, "fr": {"text": OLD_DE, "entities": []}}


async def test_a_main_text_the_owner_edited_stays(tmp_path: Path) -> None:
    texts = {"en": {"text": OLD_EN, "entities": []}}
    db = await _old_db(tmp_path, text="Привет, друг!", texts=texts)
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    assert _main(db) == ("Привет, друг!", texts)


async def test_a_main_text_with_formatting_stays(tmp_path: Path) -> None:
    entities = '[{"type": "bold", "offset": 0, "length": 3}]'
    db = await _old_db(tmp_path, entities=entities)
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    assert _main(db)[0] == OLD_MAIN


async def test_a_second_run_and_a_downgrade_leave_nothing_behind(tmp_path: Path) -> None:
    db = await _old_db(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    await asyncio.to_thread(command.stamp, _config(db), BEFORE)
    await asyncio.to_thread(_migrate, _url(db), REVISION)  # the body runs again
    assert _rows(db, "SELECT COUNT(*) FROM screens WHERE \"key\" = 'welcome'") == [(1,)]
    await asyncio.to_thread(command.downgrade, _config(db), "-1")
    assert _rows(db, "SELECT COUNT(*) FROM screens WHERE \"key\" = 'welcome'") == [(0,)]
    assert "welcomed" not in {n for _, n, *_ in _rows(db, "PRAGMA table_info(users)")}
    assert _rows(db, "SELECT COUNT(*) FROM users") == [(2,)]


async def test_a_fresh_database_gets_the_column_and_leaves_the_screen_to_the_seed(
    tmp_path: Path,
) -> None:
    db = tmp_path / "fresh.db"
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    assert _rows(db, "SELECT COUNT(*) FROM screens WHERE \"key\" = 'welcome'") == [(0,)]
    assert "welcomed" in {n for _, n, *_ in _rows(db, "PRAGMA table_info(users)")}
