"""x1videobuttons: the count buttons «10,15,25» become «1,2,5»; any other value stays."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.repos.settings import DEFAULTS

BEFORE, REVISION = "w2wheelsectors", "x1videobuttons"


def _config(url: str) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    return config


def _set(db: Path, value: str) -> None:
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM settings WHERE key = 'video_options'")
        conn.execute("INSERT INTO settings (key, value) VALUES ('video_options', ?)", (value,))


def _get(db: Path) -> str | None:
    with closing(sqlite3.connect(db)) as conn:
        row = conn.execute("SELECT value FROM settings WHERE key = 'video_options'").fetchone()
    return row[0] if row else None


@pytest.mark.parametrize(
    ("was", "now", "back"),
    [
        ("10,15,25", "1,2,5", "10,15,25"),
        ("10, 15, 25", "1,2,5", "10,15,25"),
        ("3,7", "3,7", "3,7"),  # the owner's own buttons stay
    ],
)
async def test_only_the_big_buttons_are_replaced(
    tmp_path: Path, was: str, now: str, back: str
) -> None:
    db = tmp_path / "old.db"
    config = _config(f"sqlite+aiosqlite:///{db}")
    await asyncio.to_thread(command.upgrade, config, BEFORE)
    _set(db, was)
    await asyncio.to_thread(command.upgrade, config, REVISION)
    assert _get(db) == now
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert _get(db) == back


async def test_a_database_without_the_setting_gets_none(tmp_path: Path) -> None:
    db = tmp_path / "empty.db"
    await asyncio.to_thread(command.upgrade, _config(f"sqlite+aiosqlite:///{db}"), REVISION)
    assert _get(db) is None  # the default of repos/settings.py serves it
    assert DEFAULTS["video_options"] == "1,2,5"
