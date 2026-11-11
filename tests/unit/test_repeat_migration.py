"""The repeating-broadcast migration only adds tables and leaves what is there as it was."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic.config import Config
from alembic.script import ScriptDirectory

from shop_bot.db.migrate import ALEMBIC_INI
from tests.unit.test_migrations import _migrate

BEFORE = "d2e6a4b8c903"
THIS = "e8c3b5a1d742"
TABLES = {"repeat_broadcasts", "repeat_slots", "repeat_messages", "repeat_deliveries"}


def _tables(path: Path) -> set[str]:
    with closing(sqlite3.connect(path)) as db:
        return {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}


def _rows(db: sqlite3.Connection) -> list[str]:
    """Every row of every table as an INSERT statement (the version marker aside)."""
    return [
        line
        for line in db.iterdump()
        if line.startswith("INSERT INTO") and "alembic_version" not in line
    ]


def test_there_is_one_head_and_it_is_this_migration() -> None:
    scripts = ScriptDirectory.from_config(Config(str(ALEMBIC_INI)))
    assert len(scripts.get_heads()) == 1
    assert scripts.get_revision(THIS).down_revision == BEFORE


async def test_upgrade_adds_the_tables_and_keeps_the_data(tmp_path: Path) -> None:
    path = tmp_path / "shop.db"
    url = f"sqlite+aiosqlite:///{path}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    assert not TABLES & _tables(path)
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("INSERT INTO users (id,first_name,blocked,lang) VALUES (1,'Buyer',0,'de')")
        db.execute(
            "INSERT INTO orders (id,user_id,product_name,price_cents,discount_cents,"
            "total_cents,status,content,source) VALUES (1,1,'Video',100,0,100,'delivered','x','video')"
        )
        before = _rows(db)
    # Check this additive migration in isolation; later screen migrations add editable rows.
    await asyncio.to_thread(_migrate, url, THIS)
    assert TABLES <= _tables(path)
    with closing(sqlite3.connect(path)) as db:
        after = _rows(db)
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []
        assert db.execute("SELECT version_num FROM alembic_version").fetchall() == [(THIS,)]
    assert after == before  # not one existing row, in any table, was touched
    await asyncio.to_thread(_migrate, url, THIS)  # a second run changes nothing
    assert TABLES <= _tables(path)
