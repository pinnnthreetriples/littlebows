import asyncio
import importlib.util
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI, upgrade
from shop_bot.services.seed_data import SCREENS
from tests.unit.test_migrations import _migrate

BEFORE = "d3b9f7a1c254"
MIGRATION = ALEMBIC_INI.parent / "alembic" / "versions" / "a7c4e9b2d813_videos.py"
MOVED = ("videos", "video_count")
BUTTONS = "SELECT row, pos, text, action, style, icon_emoji_id FROM buttons WHERE screen_id = ?"


def _module():
    spec = importlib.util.spec_from_file_location("videos_migration", MIGRATION)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _seeded(key: str) -> list[tuple]:
    return [
        (r, p, b["text"], b["action"], b["style"], b.get("icon"))
        for r, row in enumerate(SCREENS[key]["rows"])
        for p, b in enumerate(row)
    ]


def _actions(db: Path, key: str) -> list[tuple[int, str]]:
    with closing(sqlite3.connect(db)) as conn:
        found = conn.execute('SELECT id FROM screens WHERE "key" = ?', (key,)).fetchone()
        if found is None:
            return []
        rows = conn.execute(f"{BUTTONS} ORDER BY row, pos", (found[0],)).fetchall()
        return [(r, a) for r, _p, _t, a, _s, _i in rows]


def test_migration_holds_the_seeded_screens_and_buttons() -> None:
    module = _module()
    for key, (title, text, buttons) in module.SCREENS.items():
        if key not in SCREENS:  # the two old payment screens: a later migration replaced them
            continue
        if key in MOVED:  # u2videomenu made `videos` the chooser and re-pointed the count's back
            continue
        assert (title, text) == (SCREENS[key]["title"], SCREENS[key]["text"]), key
        if key != "video_bought":  # its «Мои видео» button became «МОЙ АРХИВ» later
            assert [tuple(b) for b in buttons] == _seeded(key), key
    # Its menu rows (under «Помощь» and in the profile) belong to screens a later migration removed.


def _old_menus(db: Path) -> None:
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM screens")
        conn.executemany(
            "INSERT INTO screens (id, key, title, text, entities) VALUES (?, ?, 'M', 'hi', '[]')",
            [(50, "main"), (51, "profile")],
        )
        conn.executemany(
            "INSERT INTO buttons (screen_id, row, pos, text, action, visible) VALUES (?, ?, 0, 'x', ?, 1)",
            [
                (50, 0, "sys:catalog"),
                (50, 1, "screen:help"),
                (50, 2, "url:https://t.me/x"),
                (51, 0, "sys:orders"),
                (51, 1, "sys:profile"),
            ],
        )


async def test_existing_database_gets_the_screens_and_the_menu_rows(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    _old_menus(db)
    await upgrade(url)
    await upgrade(url)  # a second run changes nothing
    for key in _module().SCREENS:
        wanted = [(r, a) for r, _p, _t, a, _s, _i in _seeded(key)] if key in SCREENS else []
        assert wanted == _actions(db, key), key
    # The menu and the profile this migration added to were replaced by a later one.
    assert [a for _r, a in _actions(db, "main")] == [a for _r, _p, _t, a, _s, _i in _seeded("main")]
    assert _actions(db, "profile") == []

    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert _actions(db, "videos") == []
    # Going down removes the video button it added; the later migration's menu is not undone.
    assert "sys:videos" not in [a for _r, a in _actions(db, "main")]
    assert _actions(db, "profile") == []


async def test_fresh_database_leaves_the_screens_to_the_seed(tmp_path: Path) -> None:
    db = tmp_path / "fresh.db"
    await upgrade(f"sqlite+aiosqlite:///{db}")
    assert _actions(db, "videos") == [] and _actions(db, "main") == []
