"""The migration of `payouts.held_at`, up and down on a database with a payout in every status."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from tests.unit.test_migrations import _migrate

BEFORE, REVISION = "zk1nosupport", "zl1payoutheld"


async def test_no_old_payout_is_stopped_and_the_table_keeps_its_trigger(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)

    def dump() -> list[str]:
        with closing(sqlite3.connect(db)) as conn:
            return [line for line in conn.iterdump() if "alembic_version" not in line]

    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (7, 'Аня', 0)")
        conn.executemany(
            "INSERT INTO payouts (id, user_id, amount, status, request_id)"
            " VALUES (?, 7, 650, ?, 'r' || ?1)",
            [(1, "new"), (2, "sent"), (3, "rejected")],
        )
    before = dump()

    await asyncio.to_thread(_migrate, url, REVISION)
    changed = [line for line in dump() if line not in before]
    assert all(
        line.startswith(("CREATE TABLE payouts", 'INSERT INTO "payouts"')) for line in changed
    )
    with closing(sqlite3.connect(db)) as conn, conn:
        held = conn.execute("SELECT id, held_at FROM payouts ORDER BY id").fetchall()
        assert held == [(1, None), (2, None), (3, None)]
        with pytest.raises(sqlite3.IntegrityError, match="payouts are never deleted"):
            conn.execute("DELETE FROM payouts")

    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert dump() == before
