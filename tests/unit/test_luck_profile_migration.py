"""z3luckprofile adds only the screens «luck_profile» and «stars_topup» of a seeded base: as the
seed has them, once, keeping a screen the owner has, and goes back."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services import seed_data
from tests.unit.test_migrations import _migrate

BEFORE, THIS = "z2oneoff", "z3luckprofile"
KEYS = ("luck_profile", "stars_topup")


def _url(db: Path) -> str:
    return f"sqlite+aiosqlite:///{db}"


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


def _screen(db: Path, key: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(
            "SELECT screens.title, screens.text, buttons.row, buttons.pos, buttons.text, "
            "buttons.action, buttons.style, buttons.icon_emoji_id "
            "FROM screens JOIN buttons ON buttons.screen_id = screens.id "
            'WHERE screens."key" = ? ORDER BY buttons.row, buttons.pos',
            (key,),
        ).fetchall()


def _seeded(key: str) -> list[tuple]:
    spec = seed_data.SCREENS[key]
    return [
        (spec["title"], spec["text"], r, p, b["text"], b["action"], b["style"], b["icon"])
        for r, row in enumerate(spec["rows"])
        for p, b in enumerate(row)
    ]


async def _seeded_before(tmp_path: Path) -> Path:
    db = tmp_path / "prod.db"
    await asyncio.to_thread(_migrate, _url(db), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES ('main', 'Главное', 'x', '[]', '{}')"
        )
    return db


async def test_a_seeded_base_gets_the_screens_as_the_seed_has_them(tmp_path: Path) -> None:
    db = await _seeded_before(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    await asyncio.to_thread(_migrate, _url(db), "head")
    await asyncio.to_thread(_migrate, _url(db), "head")  # a second run changes nothing
    for key in KEYS:
        assert _screen(db, key) == _seeded(key)


async def test_an_empty_base_leaves_the_screens_to_the_seed(tmp_path: Path) -> None:
    db = tmp_path / "new.db"
    await asyncio.to_thread(_migrate, _url(db), "head")
    assert _rows(db, "SELECT 1 FROM screens WHERE \"key\" = 'luck_profile'") == []


async def test_a_screen_the_owner_has_is_kept(tmp_path: Path) -> None:
    db = await _seeded_before(tmp_path)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES ('luck_profile', 'Мой', 'мой текст', '[]', '{}')"
        )
    await asyncio.to_thread(_migrate, _url(db), THIS)
    assert _rows(db, "SELECT text FROM screens WHERE \"key\" = 'luck_profile'") == [("мой текст",)]
    assert _screen(db, "stars_topup") == _seeded("stars_topup")


async def test_downgrade_drops_the_screens(tmp_path: Path) -> None:
    db = await _seeded_before(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", _url(db))
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert _rows(db, "SELECT 1 FROM screens WHERE \"key\" IN ('luck_profile', 'stars_topup')") == []
    assert _rows(db, "SELECT 1 FROM screens WHERE \"key\" = 'main'") == [(1,)]
