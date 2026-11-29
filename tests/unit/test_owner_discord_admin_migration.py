"""The owner's Discord account is made an admin once it has started the bot."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI

BEFORE, REVISION = "t8discordwheel", "t9ownerdiscord"
OWNER = 1076926540429926470


def _config(url: str) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    return config


def _admins(db: Path) -> list[int]:
    with closing(sqlite3.connect(db)) as conn:
        return [user_id for (user_id,) in conn.execute("SELECT user_id FROM admins")]


async def _at_before(tmp_path: Path) -> tuple[Path, str]:
    db = tmp_path / "bot.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(command.upgrade, _config(url), BEFORE)
    return db, url


async def test_the_owner_who_started_the_bot_becomes_an_admin_once(tmp_path: Path) -> None:
    db, url = await _at_before(tmp_path)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT INTO users (id, first_name, blocked, platform) VALUES (?, 'Owner', 0, 'dc')",
            (OWNER,),
        )
    await asyncio.to_thread(command.upgrade, _config(url), REVISION)
    assert _admins(db) == [OWNER]
    await asyncio.to_thread(command.downgrade, _config(url), BEFORE)
    assert _admins(db) == []
    await asyncio.to_thread(command.upgrade, _config(url), REVISION)
    await asyncio.to_thread(command.upgrade, _config(url), REVISION)
    assert _admins(db) == [OWNER]


async def test_nothing_is_added_before_the_owner_starts_the_bot(tmp_path: Path) -> None:
    db, url = await _at_before(tmp_path)
    await asyncio.to_thread(command.upgrade, _config(url), REVISION)
    assert _admins(db) == []
