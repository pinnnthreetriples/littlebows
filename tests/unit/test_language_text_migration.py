"""The language screen's text loses its «·»: two lines, only where the owner has not edited it."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI

BEFORE, REVISION = "x1webaccess", "x2langtext"
OLD = "🌐 Choose your language · Выберите язык"
NEW = "🌐 Choose your language\nВыберите язык"


def _config(url: str) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    return config


def _text(db: Path) -> str:
    with closing(sqlite3.connect(db)) as conn:
        (text,) = conn.execute("SELECT text FROM screens WHERE key = 'language'").fetchone()
    return text


async def _at_before(tmp_path: Path, text: str) -> tuple[Path, str]:
    db = tmp_path / "old.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(command.upgrade, _config(url), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM screens WHERE key = 'language'")
        conn.execute(
            "INSERT INTO screens (key, title, text, entities) VALUES ('language', '', ?, '[]')",
            (text,),
        )
    return db, url


async def test_the_shipped_text_gets_two_lines_and_back(tmp_path: Path) -> None:
    db, url = await _at_before(tmp_path, OLD)
    await asyncio.to_thread(command.upgrade, _config(url), REVISION)
    assert _text(db) == NEW
    await asyncio.to_thread(command.downgrade, _config(url), BEFORE)
    assert _text(db) == OLD


async def test_an_edited_text_is_left_alone(tmp_path: Path) -> None:
    db, url = await _at_before(tmp_path, "🌐 Язык · Language")
    await asyncio.to_thread(command.upgrade, _config(url), REVISION)
    assert _text(db) == "🌐 Язык · Language"
