"""The migration that DELETES the balance, the top-ups and the balance journal: what it removes,
what it must keep, and the way back (empty)."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI, upgrade
from tests.unit.test_migrations import _migrate

BEFORE = "f4c1a8d6b207"


def _old_data(db: Path) -> None:
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT INTO users (id, first_name, balance_cents, debt_cents, blocked)"
            " VALUES (1, 'a', 700, 20, 0), (2, 'b', 0, 0, 0)"
        )
        conn.execute(
            "INSERT INTO orders (id, user_id, product_name, price_cents, discount_cents,"
            " total_cents, status, content, source) VALUES (1, 1, 'v', 100, 0, 100, 'delivered',"
            " 'x', 'video')"
        )
        conn.execute(
            "INSERT INTO topups (id, user_id, method, amount_cents, status, stars_charge_id)"
            " VALUES (1, 1, 'stars', 1000, 'paid', 'ch-1')"
        )
        conn.execute(
            "INSERT INTO balance_ops (user_id, delta_cents, balance_after_cents, kind, topup_id)"
            " VALUES (1, 700, 700, 'topup', 1)"
        )
        conn.execute(
            "INSERT INTO invoices (id, user_id, kind, item, method, status, cents, stars,"
            " stars_charge_id, order_id) VALUES (1, 1, 'video', 1, 'stars', 'delivered', 100, 80,"
            " 'ch-2', 1)"
        )
        conn.executemany(
            "INSERT INTO stars_payments (charge_id, payer_id, payload, currency, total_amount,"
            " status, topup_id, invoice_id) VALUES (?, 1, ?, 'XTR', 80, 'credited', ?, ?)",
            [("ch-1", "topup-1", 1, None), ("ch-2", "inv-1", None, 1)],
        )


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


def _columns(db: Path, table: str) -> set[str]:
    return {row[1] for row in _rows(db, f"PRAGMA table_info('{table}')")}


def _tables(db: Path) -> set[str]:
    return {name for (name,) in _rows(db, "SELECT name FROM sqlite_master WHERE type='table'")}


@pytest.fixture
async def migrated(tmp_path: Path) -> tuple[Path, str]:
    db = tmp_path / "prod.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    _old_data(db)
    await upgrade(url)
    await upgrade(url)  # a second run changes nothing
    return db, url


async def test_the_balance_tables_and_columns_are_gone(migrated: tuple[Path, str]) -> None:
    db, _ = migrated
    assert not {"topups", "balance_ops"} & _tables(db)
    assert not {"balance_cents", "debt_cents"} & _columns(db, "users")
    assert "topup_id" not in _columns(db, "stars_payments")


async def test_users_orders_invoices_and_stars_payments_survive(
    migrated: tuple[Path, str],
) -> None:
    db, _ = migrated
    assert _rows(db, "SELECT id, first_name FROM users ORDER BY id") == [(1, "a"), (2, "b")]
    assert _rows(db, "SELECT id, source FROM orders") == [(1, "video")]
    assert _rows(db, "SELECT id, status, order_id FROM invoices") == [(1, "delivered", 1)]
    assert _rows(db, "SELECT charge_id, status, invoice_id FROM stars_payments ORDER BY id") == [
        ("ch-1", "credited", None),
        ("ch-2", "credited", 1),
    ]


async def test_downgrade_brings_the_empty_tables_and_columns_back(
    migrated: tuple[Path, str],
) -> None:
    db, url = migrated
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert {"topups", "balance_ops"} <= _tables(db)
    assert (
        _rows(db, "SELECT id FROM topups") == [] and _rows(db, "SELECT id FROM balance_ops") == []
    )
    assert {"balance_cents", "debt_cents"} <= _columns(db, "users")
    assert _rows(db, "SELECT id, balance_cents FROM users ORDER BY id") == [(1, 0), (2, 0)]
    assert "topup_id" in _columns(db, "stars_payments")
    await upgrade(url)  # and forward again
    assert not {"topups", "balance_ops"} & _tables(db)
