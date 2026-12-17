"""The migration to «💎 Полный доступ»: the tables, the five placeholder tariffs, the old screen."""

import asyncio
import importlib.util
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services import seed_data
from tests.unit.test_migrations import _migrate
from tests.unit.ty_history import before

BEFORE = "c4a7d9e2b815"
REVISION = "d8f3a1c6e425"
MIGRATION = ALEMBIC_INI.parent / "alembic" / "versions" / "d8f3a1c6e425_full_access_tariffs.py"
OLD_TEXT = "💎 Полный доступ\n\nСкоро здесь появятся тарифы."


def _old_db(db: Path, text: str) -> None:
    """The screen as the previous version seeded it, with a translation of its text."""
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM buttons")
        conn.execute("DELETE FROM screens")
        conn.execute(
            "INSERT INTO screens (id, key, title, text, entities, texts) VALUES"
            " (1, 'full_access', '', ?, '[]', '{\"de\": {\"text\": \"alt\", \"entities\": []}}')",
            (text,),
        )
        conn.execute(
            "INSERT INTO buttons (screen_id, row, pos, text, action, visible)"
            " VALUES (1, 0, 0, '⬅️ Назад', 'screen:main', 1)"
        )


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


async def _upgraded(tmp_path: Path, text: str = OLD_TEXT) -> Path:
    db, url = tmp_path / "prod.db", f"sqlite+aiosqlite:///{tmp_path / 'prod.db'}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    _old_db(db, text)
    await asyncio.to_thread(_migrate, url, REVISION)
    await asyncio.to_thread(_migrate, url, REVISION)  # a second run changes nothing
    return db


def test_the_migration_holds_the_seeded_values() -> None:
    spec = importlib.util.spec_from_file_location("full_access_migration", MIGRATION)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    assert module.TARIFFS == seed_data.TARIFFS
    assert module.TARIFF_DESCRIPTION == seed_data.TARIFF_DESCRIPTION
    assert module.NEW_TEXT == before(seed_data.SCREENS["full_access"]["text"])
    assert module.OLD_TEXT == seed_data.SCREENS["full_access_soon"]["text"] == OLD_TEXT
    assert module.SLOT == ("Тарифы", "slot:tariffs")


async def test_the_placeholder_tariffs_are_added_once(tmp_path: Path) -> None:
    db = await _upgraded(tmp_path)
    rows = _rows(
        db,
        "SELECT position, name, url, price_stars, price_cents, enabled, names, texts"
        " FROM full_access_tariffs ORDER BY position",
    )
    assert rows == [(n, f"Тариф {n}", None, 0, 0, 1, "{}", "{}") for n in range(1, 6)]
    assert _rows(db, "SELECT value FROM settings WHERE key = 'tariffs_seeded'") == [("1",)]
    assert _rows(db, "SELECT COUNT(*) FROM tariff_purchases") == [(0,)]


async def test_a_tariff_the_owner_deleted_does_not_come_back(tmp_path: Path) -> None:
    db = await _upgraded(tmp_path)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM full_access_tariffs WHERE position > 2")
    await asyncio.to_thread(_migrate, f"sqlite+aiosqlite:///{db}", REVISION)
    assert _rows(db, "SELECT COUNT(*) FROM full_access_tariffs") == [(2,)]


async def test_the_screen_becomes_the_list_while_its_text_is_the_factory_one(
    tmp_path: Path,
) -> None:
    db = await _upgraded(tmp_path)
    text, texts = _rows(db, "SELECT text, texts FROM screens WHERE key = 'full_access'")[0]
    assert text == before(seed_data.SCREENS["full_access"]["text"]) and texts == "{}"
    buttons = _rows(db, "SELECT row, pos, text, action FROM buttons WHERE screen_id = 1 ORDER BY 1")
    assert buttons == [(0, 0, "Тарифы", "slot:tariffs"), (1, 0, "⬅️ Назад", "screen:main")]


async def test_the_owners_own_text_stays_but_the_button_block_is_added(tmp_path: Path) -> None:
    db = await _upgraded(tmp_path, "мой текст")
    text, texts = _rows(db, "SELECT text, texts FROM screens WHERE key = 'full_access'")[0]
    assert text == "мой текст" and "alt" in texts
    assert [r[0] for r in _rows(db, "SELECT action FROM buttons ORDER BY row")] == [
        "slot:tariffs",
        "screen:main",
    ]


async def test_downgrade_drops_the_tables(tmp_path: Path) -> None:
    db = await _upgraded(tmp_path)
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db}")
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    tables = {r[0] for r in _rows(db, "SELECT name FROM sqlite_master WHERE type = 'table'")}
    assert "full_access_tariffs" not in tables and "tariff_purchases" not in tables
    assert _rows(db, "SELECT COUNT(*) FROM settings WHERE key = 'tariffs_seeded'") == [(0,)]
