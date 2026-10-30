import asyncio
import importlib.util
import json
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI, upgrade
from shop_bot.services.entities import dump_entities
from shop_bot.services.html_text import from_html
from shop_bot.services.seed_copier import COPIER_SCREENS
from tests.unit.test_migrations import _migrate

BEFORE = "a6d3f8b2c4e1"
MIGRATION = ALEMBIC_INI.parent / "alembic" / "versions" / "b9e4c2a7d153_copier_screens.py"


def _downgrade(url: str, revision: str) -> None:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    command.downgrade(config, revision)


def _screens(db: Path) -> dict[str, tuple[str, str, list]]:
    with closing(sqlite3.connect(db)) as conn:
        found = conn.execute('SELECT id, "key", title, text, entities FROM screens').fetchall()
        return {
            key: (
                title,
                text,
                json.loads(entities),
                conn.execute(
                    "SELECT row, pos, text, action, style, icon_emoji_id FROM buttons "
                    "WHERE screen_id = ? ORDER BY row, pos",
                    (sid,),
                ).fetchall(),
            )
            for sid, key, title, text, entities in found
        }


def test_migration_holds_the_same_screens_as_the_seed() -> None:
    spec = importlib.util.spec_from_file_location("copier_screens_migration", MIGRATION)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    frozen = {s["key"]: s for s in module.SCREENS}
    assert frozen.keys() == COPIER_SCREENS.keys()
    for key, seeded in COPIER_SCREENS.items():
        text, entities = from_html(seeded["html"])
        buttons = [
            (r, p, b["text"], b["action"], b["style"], b.get("icon"))
            for r, row in enumerate(seeded["rows"])
            for p, b in enumerate(row)
        ]
        assert frozen[key]["title"] == seeded["title"]
        assert frozen[key]["text"] == text
        assert json.loads(frozen[key]["entities"]) == dump_entities(entities)
        assert [tuple(b) for b in frozen[key]["buttons"]] == buttons


async def test_existing_database_gets_the_missing_screens_once(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT INTO screens (id, key, title, text, entities) "
            "VALUES (50, 'main', 'Главное меню', 'привет', '[]')"
        )
        conn.execute(
            "INSERT INTO screens (id, key, title, text, entities) "
            "VALUES (5, 'channel_copier', 'Копирование каналов', 'старт', '[]')"
        )
        conn.execute(
            "INSERT INTO buttons (screen_id, row, pos, text, action, visible) "
            "VALUES (5, 0, 0, '🚀 Начать копирование', 'sys:copier_new', 1)"
        )
        conn.execute(
            "INSERT INTO screens (id, key, title, text, entities) "
            "VALUES (6, 'copier_status', 'Свой статус', 'мой текст', '[]')"
        )
    await upgrade(url)
    await upgrade(url)  # a second run changes nothing
    screens = _screens(db)

    assert screens["channel_copier"][1:] == (
        "старт",
        [],
        [(0, 0, "🚀 Начать копирование", "sys:copier_new", None, None)],
    )
    assert screens["copier_status"] == ("Свой статус", "мой текст", [], [])  # kept as it was
    source = screens["copier_source"]
    assert source[0] == "Копирование: шаг 1 — источник"
    assert source[1].startswith("📥 Шаг 1 из 2")
    assert {"type": "bold", "offset": 3, "length": 46} in source[2]
    assert source[3] == [(0, 0, "❌ Отмена", "sys:channel_copier", "danger", "5249324237650414347")]
    assert set(COPIER_SCREENS) <= set(screens)

    await asyncio.to_thread(_downgrade, url, BEFORE)
    left = _screens(db)
    assert not set(COPIER_SCREENS) & set(left)
    assert {"main", "channel_copier"} <= set(left)
    assert left["channel_copier"] == screens["channel_copier"]
    with closing(sqlite3.connect(db)) as conn:
        orphans = "SELECT COUNT(*) FROM buttons WHERE screen_id NOT IN (SELECT id FROM screens)"
        assert conn.execute(orphans).fetchone() == (0,)


async def test_fresh_database_is_left_to_the_seed(tmp_path: Path) -> None:
    db = tmp_path / "fresh.db"
    await upgrade(f"sqlite+aiosqlite:///{db}")
    # The seed adds every screen after the migrations, in the order the user meets them.
    assert not set(COPIER_SCREENS) & set(_screens(db))
