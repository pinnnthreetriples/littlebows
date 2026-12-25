"""zr1playdraws only adds: the plays and the spins made before stay as they were, up and down."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from tests.unit.test_migrations import _migrate

BEFORE, THIS = "zq1giftstarsout", "zr1playdraws"
OLD = "SELECT id, user_id, request_id, prize_id, stars, created_at FROM room_spins"


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


def _tables(db: Path) -> dict[str, str]:
    return dict(_rows(db, "SELECT name, sql FROM sqlite_master WHERE type = 'table'"))


async def test_it_adds_and_changes_nothing(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (77, 'a', 0)")
        conn.execute(
            "INSERT INTO room_spins (user_id, request_id, prize_id, stars) VALUES (77, 'r1', 8, 50)"
        )
    spins, tables = _rows(db, OLD), _tables(db)
    await asyncio.to_thread(_migrate, url, THIS)
    assert _rows(db, OLD) == spins
    assert _rows(db, "SELECT config_id, limited, admin FROM room_spins") == [(None, 0, 0)]
    after = _tables(db)
    assert after.keys() - tables.keys() == {"game_configs", "play_draws", "game_refusals"}
    assert {name for name, sql in tables.items() if after[name] != sql} == {"room_spins"}
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert _rows(db, OLD) == spins and _tables(db).keys() == tables.keys()
    assert len(_rows(db, "SELECT * FROM room_spins")[0]) == 6
