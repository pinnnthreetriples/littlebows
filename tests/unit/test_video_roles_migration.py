import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI

BEFORE, AFTER = "t9ownerdiscord", "u3videoroles"


def _run(action: str, url: str, revision: str) -> None:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    getattr(command, action)(config, revision)


def _rows(db: Path) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute("SELECT id, channel_role, starter_only FROM video_links").fetchall()


async def test_starter_videos_become_starter_and_the_migration_repeats_safely(tmp_path):
    db = tmp_path / "roles.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_run, "upgrade", url, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.executemany(
            "INSERT INTO video_links (id, url, active, starter_only) VALUES (?, ?, 1, ?)",
            [(1, "a", 0), (2, "b", 1)],
        )
    await asyncio.to_thread(_run, "upgrade", url, AFTER)
    assert _rows(db) == [(1, "regular", 0), (2, "starter", 1)]
    await asyncio.to_thread(_run, "stamp", url, BEFORE)  # a run that stopped after the DDL
    await asyncio.to_thread(_run, "upgrade", url, AFTER)
    assert _rows(db) == [(1, "regular", 0), (2, "starter", 1)]


async def test_downgrade_keeps_every_special_video_out_of_the_ordinary_pool(tmp_path):
    db = tmp_path / "roles.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_run, "upgrade", url, AFTER)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.executemany(
            "INSERT INTO video_links (id, url, active, channel_role, starter_only) "
            "VALUES (?, ?, 1, ?, ?)",
            [(1, "a", "regular", 0), (2, "b", "premium", 0), (3, "c", "starter", 1)],
        )
    await asyncio.to_thread(_run, "downgrade", url, BEFORE)
    with closing(sqlite3.connect(db)) as conn:
        columns = [row[1] for row in conn.execute("PRAGMA table_info(video_links)")]
        flags = conn.execute("SELECT id, starter_only FROM video_links ORDER BY id").fetchall()
    assert "channel_role" not in columns
    assert flags == [(1, 0), (2, 1), (3, 1)]
