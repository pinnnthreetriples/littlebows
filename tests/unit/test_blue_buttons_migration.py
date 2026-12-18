"""z5blue makes four buttons blue on an existing base, by their action, and goes back."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from tests.unit.test_migrations import _migrate

BEFORE, THIS = "z5videopeek", "z5blue"
BUTTONS = [
    ("videos_regular", "sys:video_custom", "success"),
    ("videos_regular", "sys:samples", None),
    ("videos", "sys:samples", None),
    ("archive", "sys:archive", None),
    ("support", "url:https://t.me/my_manager", None),
    ("support", "screen:main", "danger"),  # «Назад»: not one of them
]


def _url(db: Path) -> str:
    return f"sqlite+aiosqlite:///{db}"


def _styles(db: Path) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(
            'SELECT screens."key", buttons.action, buttons.style FROM buttons '
            "JOIN screens ON screens.id = buttons.screen_id WHERE buttons.text = 'b' ORDER BY buttons.id"
        ).fetchall()


async def _old_base(tmp_path: Path) -> Path:
    db = tmp_path / "prod.db"
    await asyncio.to_thread(_migrate, _url(db), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        for key in dict.fromkeys(k for k, _, _ in BUTTONS):
            conn.execute(
                'INSERT OR IGNORE INTO screens ("key", title, text, entities, texts) '
                "VALUES (?, ?, 'x', '[]', '{}')",
                (key, key),
            )
        for n, (key, action, style) in enumerate(BUTTONS):
            conn.execute(
                "INSERT INTO buttons (screen_id, row, pos, text, action, style, visible, texts) "
                "VALUES ((SELECT id FROM screens WHERE \"key\" = ?), ?, 0, 'b', ?, ?, 1, '{}')",
                (key, n, action, style),
            )
    return db


async def test_the_four_buttons_turn_blue_and_the_rest_stay(tmp_path: Path) -> None:
    db = await _old_base(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), "head")
    assert _styles(db) == [
        *[(key, action, "primary") for key, action, _ in BUTTONS[:-1]],
        ("support", "screen:main", "danger"),
    ]


async def test_downgrade_puts_the_old_colours_back(tmp_path: Path) -> None:
    db = await _old_base(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", _url(db))
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert _styles(db) == [(key, action, style) for key, action, style in BUTTONS]
