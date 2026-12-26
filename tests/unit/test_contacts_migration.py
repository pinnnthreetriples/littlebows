"""zt1contacts only adds: the invoices made before stay as they were, up and down."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from tests.unit.test_migrations import _migrate
from tests.unit.test_play_draws_migration import _rows, _tables

BEFORE, THIS = "zs1playdraws", "zt1contacts"
OLD = "SELECT id, user_id, kind, item, method, status, stars, cents, created_at FROM invoices"


async def test_it_adds_and_changes_nothing(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (77, 'a', 1)")
        conn.execute(
            "INSERT INTO invoices (user_id, kind, item, method, status, stars, cents)"
            " VALUES (77, 'game_tries', 5, 'stars', 'delivered', 115, 0)"
        )
    invoices, tables = _rows(db, OLD), _tables(db)
    await asyncio.to_thread(_migrate, url, THIS)
    assert len(invoices) == 1 and _rows(db, OLD) == invoices
    assert _rows(db, "SELECT place FROM invoices") == [(None,)]
    after = _tables(db)
    assert after.keys() - tables.keys() == {"contact_moves"}
    assert {name for name, sql in tables.items() if after[name] != sql} == {"invoices"}
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert _rows(db, OLD) == invoices and _tables(db).keys() == tables.keys()
