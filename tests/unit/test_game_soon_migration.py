"""z1gamesoon adds only the «game_soon» screen of a seeded base; it runs on an empty base and
twice over the head, keeps a screen the owner has and goes back."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services import seed_data
from tests.unit.test_migrations import _migrate

BEFORE, THIS = "y1newbiechests", "z1gamesoon"


def _url(db: Path) -> str:
    return f"sqlite+aiosqlite:///{db}"


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


def _soon(db: Path) -> list[tuple]:
    return _rows(
        db,
        "SELECT screens.title, screens.text, buttons.text, buttons.action, buttons.style, "
        "buttons.icon_emoji_id "
        "FROM screens JOIN buttons ON buttons.screen_id = screens.id "
        "WHERE screens.\"key\" = 'game_soon' ORDER BY buttons.row",
    )


async def _seeded_before(tmp_path: Path) -> Path:
    db = tmp_path / "prod.db"
    await asyncio.to_thread(_migrate, _url(db), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES ('main', 'Главное', 'x', '[]', '{}')"
        )
    return db


async def test_a_seeded_base_gets_the_screen_as_the_seed_has_it(tmp_path: Path) -> None:
    db = await _seeded_before(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    await asyncio.to_thread(_migrate, _url(db), "head")
    await asyncio.to_thread(_migrate, _url(db), "head")  # a second run changes nothing
    spec = seed_data.SCREENS["game_soon"]
    wanted = [
        (
            spec["title"],
            spec["text"],
            button["text"],
            button["action"],
            button["style"],
            button["icon"],
        )
        for row in spec["rows"]
        for button in row
    ]
    assert _soon(db) == wanted


async def test_an_empty_base_leaves_the_screen_to_the_seed(tmp_path: Path) -> None:
    db = tmp_path / "new.db"
    await asyncio.to_thread(_migrate, _url(db), "head")
    assert _soon(db) == []


async def test_a_screen_the_owner_has_is_kept(tmp_path: Path) -> None:
    db = await _seeded_before(tmp_path)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES ('game_soon', 'Мой', 'мой текст', '[]', '{}')"
        )
    await asyncio.to_thread(_migrate, _url(db), THIS)
    assert _rows(db, "SELECT text FROM screens WHERE \"key\" = 'game_soon'") == [("мой текст",)]


async def test_downgrade_drops_the_screen(tmp_path: Path) -> None:
    db = await _seeded_before(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", _url(db))
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert _rows(db, "SELECT 1 FROM screens WHERE \"key\" = 'game_soon'") == []
    assert _rows(db, "SELECT 1 FROM screens WHERE \"key\" = 'main'") == [(1,)]
