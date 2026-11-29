"""The «🎡 Колесо фортуны» button and its result screen reach a database that has the games screen."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI

BEFORE, REVISION = "t7discordvideos", "t8discordwheel"


def _config(url: str) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    return config


def _actions(db: Path, key: str) -> list[str]:
    with closing(sqlite3.connect(db)) as conn:
        rows = conn.execute(
            "SELECT b.action FROM buttons b JOIN screens s ON s.id = b.screen_id "
            "WHERE s.key = ? ORDER BY b.row, b.pos",
            (key,),
        ).fetchall()
    return [action for (action,) in rows]


async def test_the_button_lands_above_the_tries_and_the_screen_is_made(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(command.upgrade, _config(url), BEFORE)
    old = ["slot:play", "sys:tries", "screen:main"]
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM buttons")
        conn.execute("DELETE FROM screens")
        conn.execute(
            "INSERT INTO screens (id, key, title, text, entities) VALUES (9, 'games', '', '', '[]')"
        )
        conn.executemany(
            "INSERT INTO buttons (screen_id, row, pos, text, action, visible) "
            "VALUES (9, ?, 0, 'b', ?, 1)",
            list(enumerate(old)),
        )
    await asyncio.to_thread(command.upgrade, _config(url), REVISION)
    assert _actions(db, "games") == ["slot:play", "sys:wheel", "sys:tries", "screen:main"]
    assert _actions(db, "wheel_spin") == ["sys:wheel", "sys:tries", "sys:games"]
    await asyncio.to_thread(command.downgrade, _config(url), BEFORE)
    assert _actions(db, "games") == old and _actions(db, "wheel_spin") == []
    await asyncio.to_thread(command.upgrade, _config(url), REVISION)
    await asyncio.to_thread(command.upgrade, _config(url), REVISION)
    assert _actions(db, "games").count("sys:wheel") == 1


async def test_a_database_without_the_games_screen_is_left_alone(tmp_path: Path) -> None:
    db = tmp_path / "empty.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(command.upgrade, _config(url), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM buttons")
        conn.execute("DELETE FROM screens")
    await asyncio.to_thread(command.upgrade, _config(url), REVISION)
    with closing(sqlite3.connect(db)) as conn:
        assert conn.execute("SELECT COUNT(*) FROM screens").fetchone() == (0,)
