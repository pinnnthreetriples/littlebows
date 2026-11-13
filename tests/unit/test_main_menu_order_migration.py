"""The migration to the new order of the main menu: the keys move, the owner's texts stay."""

import asyncio
import importlib.util
import sqlite3
from contextlib import closing
from pathlib import Path

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services.seed_data import SCREENS
from tests.unit.test_migrations import _migrate

BEFORE = "e5c9b3a7d124"
REVISION = "f1b7c3d9a246"
MIGRATION = ALEMBIC_INI.parent / "alembic" / "versions" / "f1b7c3d9a246_main_menu_order.py"


def test_the_migration_holds_the_seeded_order() -> None:
    spec = importlib.util.spec_from_file_location("main_menu_order_migration", MIGRATION)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    seeded = [
        (r, p, b["action"].replace("screen:support", "sys:support"))  # see t4supportsimple
        for r, row in enumerate(SCREENS["main"]["rows"])
        for p, b in enumerate(row)
    ]
    assert list(module.ORDER) == seeded


async def test_keys_move_and_keep_the_owners_text(tmp_path: Path) -> None:
    db, url = tmp_path / "prod.db", f"sqlite+aiosqlite:///{tmp_path / 'prod.db'}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM buttons")
        conn.execute("DELETE FROM screens")
        conn.execute(
            "INSERT INTO screens (id, key, title, text, entities, texts)"
            " VALUES (1, 'main', '', 'x', '[]', '{}')"
        )
        conn.executemany(
            "INSERT INTO buttons (screen_id, row, pos, text, action, visible) VALUES (1, ?, ?, ?, ?, 1)",
            [
                (0, 0, "🎬 Купить видео", "sys:videos"),
                (0, 1, "💎 Полный доступ", "sys:full_access"),
                (1, 0, "Папка📁", "sys:archive"),
                (1, 1, "🍀 Зона удачи", "sys:games"),
                (2, 0, "💬 Поддержка", "sys:support"),
                (2, 1, "🌐 EN / RU", "sys:language"),
                (3, 0, "Канал", "url:https://t.me/x"),
            ],
        )
    await asyncio.to_thread(_migrate, url, REVISION)
    with closing(sqlite3.connect(db)) as conn:
        rows = conn.execute("SELECT row, pos, text FROM buttons ORDER BY row, pos").fetchall()
    assert rows == [
        (0, 0, "🎬 Купить видео"),
        (0, 1, "🍀 Зона удачи"),
        (1, 0, "Папка📁"),
        (1, 1, "💎 Полный доступ"),
        (2, 0, "🌐 EN / RU"),
        (2, 1, "💬 Поддержка"),
        (3, 0, "Канал"),
    ]
