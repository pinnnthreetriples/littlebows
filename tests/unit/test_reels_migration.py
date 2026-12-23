"""ze1reels: «Барабаны» come closed, with the prizes of a new database; the games there stay as they are."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services.seed_reels import FIELDS, PRIZES

BEFORE, THIS = "zf1adminjournal", "ze1reels"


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
