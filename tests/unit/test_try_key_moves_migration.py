"""The migration of the ledger of keys and tries, up and down on a database with balances."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from tests.unit.test_migrations import _migrate

BEFORE, REVISION = "zm1peekeditor", "zn1trykeymoves"


async def test_every_balance_opens_the_ledger_and_nothing_else_changes(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)

    def dump() -> list[str]:
        with closing(sqlite3.connect(db)) as conn:
            return [line for line in conn.iterdump() if "alembic_version" not in line]

    with closing(sqlite3.connect(db)) as conn, conn:
        conn.executemany(
            "INSERT INTO users (id, first_name, blocked, game_keys, game_tries, bonus_tries)"
            " VALUES (?, 'a', 0, ?, ?, ?)",
            [(1, 2, 3, 4), (2, 0, 0, 0), (3, 0, 0, 5), (900_000_000_000_001, 1, 0, 0)],
        )
    before = dump()

    await asyncio.to_thread(_migrate, url, REVISION)
    after = dump()
    assert set(before) <= set(after)
    added = [line for line in after if line not in before]
    assert len(added) == 3 + 5  # the table, its index, its trigger; a row for every balance
    with closing(sqlite3.connect(db)) as conn, conn:
        rows = conn.execute(
            "SELECT user_id, what, amount, kind, ref FROM try_key_moves ORDER BY user_id, id"
        ).fetchall()
        assert rows == [
            (1, "key", 2, "opening", None),
            (1, "bought", 3, "opening", None),
            (1, "bonus", 4, "opening", None),
            (3, "bonus", 5, "opening", None),
            (900_000_000_000_001, "key", 1, "opening", None),
        ]
        dated = "SELECT count(*) FROM try_key_moves WHERE created_at > '2026'"
        assert conn.execute(dated).fetchone() == (5,)
        with pytest.raises(sqlite3.IntegrityError, match="try_key_moves are never deleted"):
            conn.execute("DELETE FROM try_key_moves")

    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert dump() == before
