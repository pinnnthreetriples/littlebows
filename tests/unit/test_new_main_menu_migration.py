"""The migration to the new main menu: the six keys, the old screens gone, the owner's text kept."""

import asyncio
import importlib.util
import sqlite3
from contextlib import closing
from pathlib import Path

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services.seed_data import SCREENS
from tests.unit.test_migrations import _migrate
from tests.unit.ty_history import before

BEFORE = "b6e2c9a4d718"
REVISION = "c3d8f1a5e692"
MIGRATION = ALEMBIC_INI.parent / "alembic" / "versions" / "c3d8f1a5e692_new_main_menu.py"
OLD_TEXT = "Добро пожаловать в магазин! Измените этот текст в режиме правки."
# What this migration writes; the text of the seed has moved on (u6welcome).
MAIN_TEXT = "Добро пожаловать! Выберите раздел в меню внизу."
GONE = ("profile", "orders", "order", "help", "my_videos")


def _old_db(db: Path, main_text: str = OLD_TEXT) -> None:
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM buttons")  # the earlier migrations' rows, as on a seeded db
        conn.execute("DELETE FROM screens")
        screens = [(1, "main", main_text), (2, "video_bought", "ok"), (3, "games", "g")]
        screens += [(10 + n, key, "x") for n, key in enumerate(GONE)]
        conn.executemany(
            "INSERT INTO screens (id, key, title, text, entities, texts)"
            ' VALUES (?, ?, \'\', ?, \'[]\', \'{"de": {"text": "alt", "entities": []}}\')',
            screens,
        )
        conn.executemany(
            "INSERT INTO buttons (screen_id, row, pos, text, action, visible)"
            " VALUES (?, ?, 0, ?, ?, 1)",
            [
                (1, 0, "🎰 Испытать удачу", "sys:games"),
                (1, 1, "👤 Профиль", "sys:profile"),
                (1, 2, "❓ Помощь", "screen:help"),
                (1, 3, "🎬 Купить видео", "sys:videos"),
                (2, 0, "🎬 Мои видео", "sys:my_videos"),
                (2, 1, "🏠 В главное меню", "screen:main"),
                (3, 0, "Играть", "slot:play"),
                (3, 1, "📜 История", "sys:orders"),  # opened a removed screen
                (3, 2, "⬅️ Назад", "screen:main"),
                (10, 0, "x", "sys:orders"),
            ],
        )
        conn.executemany(
            "INSERT INTO settings (key, value) VALUES (?, 'x')",
            [("look_style:orders",), ("look_icon:orders",), ("look_style:pager",)],
        )


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


async def _upgraded(tmp_path: Path, main_text: str = OLD_TEXT) -> Path:
    db, url = tmp_path / "prod.db", f"sqlite+aiosqlite:///{tmp_path / 'prod.db'}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    _old_db(db, main_text)
    await asyncio.to_thread(_migrate, url, REVISION)
    await asyncio.to_thread(_migrate, url, REVISION)  # a second run changes nothing
    return db


def test_the_migration_holds_the_seeded_menu() -> None:
    spec = importlib.util.spec_from_file_location("new_main_menu_migration", MIGRATION)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    seeded = [
        # t4supportsimple (later) turned the support key into screen:support
        (r, p, before(b["text"]), b["action"].replace("screen:support", "sys:support"), b["style"])
        for r, row in enumerate(SCREENS["main"]["rows"])
        for p, b in enumerate(row)
    ]
    # The keys are the seeded ones; a later migration (main_menu_order) puts them in today's order.
    assert sorted(b[2:] for b in module.MAIN) == sorted(b[2:] for b in seeded)
    assert module.NEW_MAIN_TEXT == MAIN_TEXT


async def test_the_menu_is_replaced_and_the_old_screens_go(tmp_path: Path) -> None:
    db = await _upgraded(tmp_path)
    keys = {row[0] for row in _rows(db, "SELECT key FROM screens")}
    assert keys == {"main", "video_bought", "games"}
    menu = _rows(db, "SELECT row, pos, text, action FROM buttons WHERE screen_id = 1 ORDER BY 1, 2")
    assert [(r, p, a) for r, p, _t, a in menu] == [
        (0, 0, "sys:videos"),
        (0, 1, "sys:full_access"),
        (1, 0, "sys:archive"),
        (1, 1, "sys:games"),
        (2, 0, "sys:support"),
        (2, 1, "sys:language"),
    ]
    # «Мои видео» under a bought video leads to the archive; a button to a removed screen goes.
    assert _rows(db, "SELECT row, text, action FROM buttons WHERE screen_id = 2 ORDER BY row") == [
        (0, "📂МОЙ АРХИВ📂", "sys:archive"),
        (1, "🏠 В главное меню", "screen:main"),
    ]
    assert _rows(db, "SELECT row, action FROM buttons WHERE screen_id = 3 ORDER BY row") == [
        (0, "slot:play"),
        (1, "screen:main"),
    ]
    assert _rows(db, "SELECT COUNT(*) FROM buttons WHERE screen_id >= 10") == [(0,)]
    assert _rows(db, "SELECT key FROM settings ORDER BY key") == [("look_style:pager",)]


async def test_the_welcome_text_is_reworded_only_when_the_owner_did_not_change_it(
    tmp_path: Path,
) -> None:
    (tmp_path / "default").mkdir()
    (tmp_path / "mine").mkdir()
    default = await _upgraded(tmp_path / "default")
    changed = _rows(default, "SELECT text, texts FROM screens WHERE key = 'main'")
    assert changed[0][0] == MAIN_TEXT and changed[0][1] == "{}"
    mine = await _upgraded(tmp_path / "mine", "мой текст")
    kept = _rows(mine, "SELECT text, texts FROM screens WHERE key = 'main'")
    assert kept[0][0] == "мой текст" and "alt" in kept[0][1]
