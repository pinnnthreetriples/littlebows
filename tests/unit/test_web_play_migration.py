"""z9webplay adds the editable `web_play` screen and its two rich buttons."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from tests.unit.test_migrations import _migrate

BEFORE, THIS = "z9auditidx", "z9webplay"


def _url(db: Path) -> str:
    return f"sqlite+aiosqlite:///{db}"


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


async def _before(tmp_path: Path) -> Path:
    db = tmp_path / "web_play.db"
    await asyncio.to_thread(_migrate, _url(db), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        if not conn.execute("SELECT 1 FROM screens WHERE \"key\" = 'main'").fetchone():
            conn.execute(
                'INSERT INTO screens ("key", title, text, entities, texts)'
                " VALUES ('main', 'Main', 'Menu', '[]', '{}')"
            )
    return db


async def test_web_play_screen_upgrade_idempotent_and_downgrade(tmp_path: Path) -> None:
    db = await _before(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    screens = _rows(db, 'SELECT "key", title FROM screens WHERE "key" = \'web_play\'')
    assert len(screens) == 1
    buttons = _rows(
        db,
        "SELECT b.row, b.text, b.action, b.style FROM buttons b"
        " JOIN screens s ON s.id = b.screen_id WHERE s.\"key\" = 'web_play' ORDER BY b.row",
    )
    assert buttons == [
        (0, "🎡 Играть", "sys:web_play", "success"),
        (1, "🏠 В главное меню", "screen:main", "primary"),
    ]

    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", _url(db))
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert _rows(db, "SELECT id FROM screens WHERE \"key\" = 'web_play'") == []

    await asyncio.to_thread(_migrate, _url(db), THIS)
    assert len(_rows(db, "SELECT id FROM screens WHERE \"key\" = 'web_play'")) == 1
