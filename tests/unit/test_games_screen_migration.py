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

BEFORE = "c8f2a6d9e413"
REVISION = "d3b9f7a1c254"  # later migrations add rows of their own to the main menu
MIGRATION = ALEMBIC_INI.parent / "alembic" / "versions" / "d3b9f7a1c254_games_screen.py"
BUTTONS = "SELECT row, pos, text, action, style, icon_emoji_id FROM buttons WHERE screen_id = ?"


def _seeded(key: str) -> list[tuple]:
    return [
        (r, p, b["text"], b["action"], b["style"], b.get("icon"))
        for r, row in enumerate(SCREENS[key]["rows"])
        for p, b in enumerate(row)
    ]


def _games_then() -> list[tuple]:
    """The games screen as this migration made it: «🎟 Купить попытки» came with a later one."""
    later = ("sys:tries", "sys:wheel")
    rows = [row for row in SCREENS["games"]["rows"] if row[0]["action"] not in later]
    return [
        (r, p, b["text"], b["action"], b["style"], b.get("icon"))
        for r, row in enumerate(rows)
        for p, b in enumerate(row)
    ]


def _screen(db: Path, key: str) -> tuple | None:
    with closing(sqlite3.connect(db)) as conn:
        found = conn.execute(
            'SELECT id, title, text FROM screens WHERE "key" = ?', (key,)
        ).fetchone()
        if found is None:
            return None
        buttons = conn.execute(f"{BUTTONS} ORDER BY row, pos", (found[0],)).fetchall()
        return found[1], found[2], buttons


def test_migration_holds_the_seeded_screen_and_button() -> None:
    spec = importlib.util.spec_from_file_location("games_screen_migration", MIGRATION)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    assert module.TITLE == SCREENS["games"]["title"]  # its text was reworded by a later migration
    assert [tuple(b) for b in module.BUTTONS] == _games_then()
    # Its menu button is not checked: a later migration replaced the whole menu.


async def test_existing_database_gets_the_screen_and_the_menu_button(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM screens")
        conn.execute(
            "INSERT INTO screens (id, key, title, text, entities) VALUES (50, 'main', 'M', 'hi', '[]')"
        )
        conn.executemany(
            "INSERT INTO buttons (screen_id, row, pos, text, action, visible) VALUES (50, ?, 0, ?, ?, 1)",
            [
                (0, "Каталог", "sys:catalog"),
                (1, "Профиль", "sys:profile"),
                (2, "Помощь", "screen:help"),
            ],
        )
    await asyncio.to_thread(_migrate, url, REVISION)
    await asyncio.to_thread(_migrate, url, REVISION)  # a second run changes nothing
    games = _screen(db, "games")
    assert games is not None
    assert (games[0], games[2]) == (SCREENS["games"]["title"], _games_then())
    assert games[1].startswith("🎰 Испытай удачу")
    main = _screen(db, "main")
    assert main is not None
    assert [(r, a) for r, _p, _t, a, _s, _i in main[2]] == [
        (0, "sys:catalog"),
        (1, "sys:games"),
        (2, "sys:profile"),
        (3, "screen:help"),
    ]

    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert _screen(db, "games") is None
    main = _screen(db, "main")
    assert main is not None
    assert [(r, a) for r, _p, _t, a, _s, _i in main[2]] == [
        (0, "sys:catalog"),
        (1, "sys:profile"),
        (2, "screen:help"),
    ]


async def test_an_admin_made_games_screen_is_kept(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM screens")
        conn.execute(
            "INSERT INTO screens (id, key, title, text, entities) VALUES (50, 'main', 'M', 'hi', '[]')"
        )
        conn.execute(
            "INSERT INTO screens (id, key, title, text, entities) VALUES (51, 'games', 'Свой', 'мой', '[]')"
        )
    await upgrade(url)
    assert _screen(db, "games") == ("Свой", "мой", [])


async def test_fresh_database_leaves_the_screens_to_the_seed(tmp_path: Path) -> None:
    db = tmp_path / "fresh.db"
    await upgrade(f"sqlite+aiosqlite:///{db}")
    assert _screen(db, "games") is None and _screen(db, "main") is None
