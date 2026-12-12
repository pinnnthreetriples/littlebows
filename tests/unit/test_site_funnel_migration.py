"""x5sitefunnel: `site_opens` comes, `web_guests` gets `merged_at` and `game_plays` gets `site`
(0 for the plays already there); the rows keep everything, and the downgrade takes the three away
and keeps the rows."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI

BEFORE, THIS = "x4codetime", "x5sitefunnel"
GUEST = (2**52 + 1, 77)
PLAY = "SELECT id, user_id, request_id FROM game_plays"


def _config(db: Path) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db}")
    return config


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


def _columns(db: Path, table: str) -> list[str]:
    return [row[1] for row in _rows(db, f"PRAGMA table_info({table})")]


def _seed(db: Path) -> None:
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (77, 'a', 0)")
        conn.execute("INSERT INTO web_guests (id, merged_into) VALUES (?, ?)", GUEST)
        game = conn.execute("SELECT id FROM games LIMIT 1").fetchone()[0]
        conn.execute(
            "INSERT INTO game_plays (user_id, game_id, free, request_id, result)"
            " VALUES (77, ?, 0, 'r1', '{}')",
            (game,),
        )


async def test_the_table_and_columns_come_and_go_and_the_rows_stay(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    config = _config(db)
    await asyncio.to_thread(command.upgrade, config, BEFORE)
    _seed(db)
    plays = _rows(db, PLAY)
    await asyncio.to_thread(command.upgrade, config, THIS)
    assert _columns(db, "site_opens") == ["day", "visitors"]
    assert _rows(db, "SELECT id, merged_into, merged_at FROM web_guests") == [(*GUEST, None)]
    assert _rows(db, "SELECT site FROM game_plays") == [(0,)] and _rows(db, PLAY) == plays
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert _rows(db, "SELECT name FROM sqlite_master WHERE name = 'site_opens'") == []
    assert "merged_at" not in _columns(db, "web_guests") and "site" not in _columns(
        db, "game_plays"
    )
    assert _rows(db, "SELECT id, merged_into FROM web_guests") == [GUEST]
    assert _rows(db, PLAY) == plays
