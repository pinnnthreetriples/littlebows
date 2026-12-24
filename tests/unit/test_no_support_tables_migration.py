"""zk1nosupport drops the old support's tables and touches nothing else; the way down makes them empty."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.base import Base
from shop_bot.db.migrate import ALEMBIC_INI
from tests.unit.test_migrations import _migrate

BEFORE, REVISION = "zj1prizetold", "zk1nosupport"


async def test_the_support_tables_go_with_their_rows_and_nothing_else_changes(
    tmp_path: Path,
) -> None:
    db = tmp_path / "old.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)

    def dump() -> list[str]:
        with closing(sqlite3.connect(db)) as conn:
            return [line for line in conn.iterdump() if "alembic_version" not in line]

    empty = dump()
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (7, 'Аня', 0)")
        conn.execute("INSERT INTO support_threads (id, user_id) VALUES (1, 7)")
        conn.execute("INSERT INTO support_admin_reads VALUES (1, 5, 0)")
    full = dump()
    assert len(full) == len(empty) + 3

    await asyncio.to_thread(_migrate, url, REVISION)
    kept = dump()
    assert not [line for line in kept if "support_" in line]
    gone = [line for line in full if line not in kept]
    assert gone and all("support_" in line for line in gone)
    assert not [line for line in kept if line not in full]

    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    user = [line for line in full if line not in empty and "users" in line]
    assert sorted(dump()) == sorted(empty + user)


def test_no_model_has_a_support_table() -> None:
    assert not [name for name in Base.metadata.tables if name.startswith("support_")]
