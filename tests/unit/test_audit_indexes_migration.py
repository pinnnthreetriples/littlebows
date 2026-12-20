"""z9auditidx adds five non-unique indexes without touching uq_game_plays_free_day."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from tests.unit.test_migrations import _migrate

BEFORE, THIS = "z9starsout", "z9auditidx"
EXPECTED = {
    "ix_game_plays_user_day",
    "ix_users_withdraw_started_at",
    "ix_stars_payments_status",
    "ix_payouts_status_id",
    "ix_invoices_status_method",
}


def _url(db: Path) -> str:
    return f"sqlite+aiosqlite:///{db}"


def _indexes(db: Path) -> set[str]:
    with closing(sqlite3.connect(db)) as conn:
        rows = conn.execute("SELECT name FROM sqlite_master WHERE type='index'").fetchall()
    return {row[0] for row in rows}


async def test_audit_indexes_upgrade_downgrade_and_duplicates(tmp_path: Path) -> None:
    db = tmp_path / "audit_idx.db"
    await asyncio.to_thread(_migrate, _url(db), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (10, '', 0)")
        conn.execute(
            "INSERT INTO games (id, kind, title, enabled, sort) VALUES"
            " (100, 't1', 'T1', 0, 1), (101, 't2', 'T2', 0, 2)"
        )
        conn.execute(
            "INSERT INTO game_plays (user_id, game_id, free, day, request_id, result) VALUES"
            " (10, 100, 1, '2026-12-20', 'dup-req-1', '{}'),"
            " (10, 101, 1, '2026-12-20', 'dup-req-2', '{}')"
        )

    await asyncio.to_thread(_migrate, _url(db), THIS)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    assert EXPECTED <= _indexes(db)
    assert "uq_game_plays_free_day" in _indexes(db)

    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", _url(db))
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert EXPECTED.isdisjoint(_indexes(db))

    await asyncio.to_thread(_migrate, _url(db), THIS)
    assert EXPECTED <= _indexes(db)
