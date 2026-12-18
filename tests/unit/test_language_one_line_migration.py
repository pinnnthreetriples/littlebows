"""z7langtext shortens the language picker's seeded text, keeps one the owner wrote, goes back."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from tests.unit.test_migrations import _migrate

BEFORE, THIS = "z6peekrest", "z7langtext"
OLD, NEW = "🌐 Choose your language\nВыбери язык", "🌐 Choose your language"


def _url(db: Path) -> str:
    return f"sqlite+aiosqlite:///{db}"


def _text(db: Path) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute("SELECT text FROM screens WHERE \"key\" = 'language'").fetchall()


async def _base(tmp_path: Path, text: str) -> Path:
    db = tmp_path / "prod.db"
    await asyncio.to_thread(_migrate, _url(db), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM screens WHERE \"key\" = 'language'")
        conn.execute(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES ('language', 'Язык', ?, '[]', '{}')",
            (text,),
        )
    return db


async def test_the_seeded_text_becomes_one_line_and_goes_back(tmp_path: Path) -> None:
    db = await _base(tmp_path, OLD)
    await asyncio.to_thread(_migrate, _url(db), "head")
    assert _text(db) == [(NEW,)]
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", _url(db))
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert _text(db) == [(OLD,)]


async def test_the_older_seeded_text_becomes_one_line_too(tmp_path: Path) -> None:
    db = await _base(tmp_path, "🌐 Choose your language\nВыберите язык")
    await asyncio.to_thread(_migrate, _url(db), THIS)
    assert _text(db) == [(NEW,)]


async def test_the_owners_own_text_stays(tmp_path: Path) -> None:
    db = await _base(tmp_path, "Язык / Language")
    await asyncio.to_thread(_migrate, _url(db), THIS)
    assert _text(db) == [("Язык / Language",)]
