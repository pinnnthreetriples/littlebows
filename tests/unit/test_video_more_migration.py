"""x2videomore: the slot «Ещё видео» lands on a first row of «Видео: выданы» and comes off."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI

BEFORE, REVISION = "x2langtext", "x2videomore"
SLOT = "slot:video_more"


def _config(url: str) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    return config


def _rows(db: Path) -> list[tuple[int, str]]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(
            "SELECT b.row, b.action FROM buttons b JOIN screens s ON s.id = b.screen_id "
            "WHERE s.key = 'video_bought' ORDER BY b.row, b.pos"
        ).fetchall()


def _old_screen(db: Path) -> None:
    """The screen as an owner may have it: a text of his own, an extra button."""
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM buttons")
        conn.execute("DELETE FROM screens")
        conn.execute(
            "INSERT INTO screens (id, key, title, text, entities) "
            "VALUES (1, 'video_bought', '', 'мой', '[]')"
        )
        buttons = [(0, "sys:archive"), (1, "screen:main"), (2, "url:https://t.me/help")]
        conn.executemany(
            "INSERT INTO buttons (screen_id, row, pos, text, action, visible) "
            "VALUES (1, ?, 0, 'кнопка', ?, 1)",
            buttons,
        )


async def test_the_slot_lands_first_and_comes_off_again(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    config = _config(f"sqlite+aiosqlite:///{db}")
    await asyncio.to_thread(command.upgrade, config, BEFORE)
    _old_screen(db)
    before = _rows(db)
    await asyncio.to_thread(command.upgrade, config, REVISION)
    assert _rows(db) == [(0, SLOT), *((row + 1, action) for row, action in before)]
    with closing(sqlite3.connect(db)) as conn:
        assert conn.execute("SELECT text FROM screens").fetchall() == [("мой",)]
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert _rows(db) == before
    await asyncio.to_thread(command.upgrade, config, REVISION)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    await asyncio.to_thread(command.upgrade, config, "head")
    assert [action for _, action in _rows(db)].count(SLOT) == 1


async def test_an_empty_database_gets_no_button(tmp_path: Path) -> None:
    db = tmp_path / "empty.db"
    await asyncio.to_thread(command.upgrade, _config(f"sqlite+aiosqlite:///{db}"), REVISION)
    assert _rows(db) == []  # the seed makes the screen, with the slot
