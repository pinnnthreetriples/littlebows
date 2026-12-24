"""ze1reels: «Барабаны» come closed, with the prizes of a new database; the games there stay as they are,
and the way back leaves no play without its game."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services.seed_reels import FIELDS, PRIZES

BEFORE, THIS = "zm1peekeditor", "ze1reels"


def _config(db: Path) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db}")
    return config


def _games(db: Path) -> list[tuple[str, int]]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute("SELECT kind, enabled FROM games ORDER BY id").fetchall()


async def test_the_game_comes_closed_and_goes_with_the_downgrade(tmp_path: Path) -> None:
    db = tmp_path / "bot.db"
    await asyncio.to_thread(command.upgrade, _config(db), BEFORE)
    before = _games(db)
    await asyncio.to_thread(command.upgrade, _config(db), THIS)
    assert _games(db) == [*before, ("reels", 0)]
    with closing(sqlite3.connect(db)) as conn:
        assert conn.execute(
            f"SELECT {', '.join(FIELDS)} FROM reel_prizes ORDER BY id"  # noqa: S608 - our own names
        ).fetchall() == list(PRIZES)
    await asyncio.to_thread(command.downgrade, _config(db), BEFORE)
    assert _games(db) == before


async def test_the_way_back_leaves_no_play_without_its_game(tmp_path: Path) -> None:
    db = tmp_path / "bot.db"
    await asyncio.to_thread(command.upgrade, _config(db), THIS)
    games = _games(db)
    with closing(sqlite3.connect(db)) as conn:
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (1, '', 0)")
        conn.execute(
            "INSERT INTO game_plays (id, user_id, game_id, free, request_id, result) "
            "SELECT 1, 1, id, 0, 'reel-0001', '{}' FROM games WHERE kind = 'reels'"
        )
        conn.execute(
            "INSERT INTO reel_spins (play_id, user_id, source, kind, grid) "
            "VALUES (1, 1, 'bonus', 'empty', '[]')"
        )
        conn.commit()
    for step, target in ((command.downgrade, BEFORE), (command.upgrade, THIS)):
        await asyncio.to_thread(step, _config(db), target)
        with closing(sqlite3.connect(db)) as conn:
            assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
            assert conn.execute("SELECT count(*) FROM game_plays").fetchall() == [(1,)]
        assert _games(db) == games  # the game stays, closed, and does not come twice
