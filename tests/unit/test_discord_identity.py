"""The old migration that moved Discord users into `users` (t6discordidentity). The Discord bot is
gone; the migration stays in the history, so an old database must still pass through it."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI, upgrade
from tests.unit.test_migrations import _migrate, _up

DC = 1076926540429926470


BEFORE, REVISION = "t5discordusers", "t6discordidentity"


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


async def test_migration_backfills_discord_users_and_goes_back(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (5, 'tg', 0)")
        conn.execute(
            "INSERT INTO discord_users (id, username, display_name, lang, banned)"
            " VALUES (?, 'ann', 'Ann', 'ru', 1)",
            (DC,),
        )
    await _up(url, REVISION)  # later migrations drop what it looks at
    await _up(url, REVISION)
    assert _rows(db, "SELECT id, platform FROM users ORDER BY id") == [(5, "tg"), (DC, "dc")]
    assert _rows(
        db,
        "SELECT username, first_name, lang, banned, blocked FROM users WHERE id=1076926540429926470",
    ) == [("ann", "Ann", "ru", 1, 0)]
    assert _rows(db, "SELECT dm_channel_id FROM discord_users") == [(None,)]

    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    columns = {r[1] for r in _rows(db, "PRAGMA table_info('users')")}
    assert "platform" not in columns
    assert "dm_channel_id" not in {r[1] for r in _rows(db, "PRAGMA table_info('discord_users')")}
    assert _rows(db, "SELECT id FROM users ORDER BY id") == [(5,), (DC,)]
    await upgrade(url)
