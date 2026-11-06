import asyncio
import sqlite3
from contextlib import closing
from datetime import datetime
from pathlib import Path

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy import create_engine
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from shop_bot.db.base import Base
from shop_bot.db.migrate import ALEMBIC_INI, upgrade
from shop_bot.repos.payments import TopUpRepo


async def test_migrations_match_models(tmp_path: Path) -> None:
    db = tmp_path / "migrated.db"
    await upgrade(f"sqlite+aiosqlite:///{db}")
    engine = create_engine(f"sqlite:///{db}")
    with engine.connect() as conn:
        diff = compare_metadata(MigrationContext.configure(conn), Base.metadata)
    engine.dispose()
    assert diff == []


def _migrate(url: str, revision: str) -> None:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    command.upgrade(config, revision)


async def test_stars_button_lands_under_cryptobot(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    await asyncio.to_thread(_migrate, f"sqlite+aiosqlite:///{db}", "0cffcff0e1a9")
    old = ["sys:topup_crypto", "sys:topup_cryptobot", "sys:topup_sbp", "sys:profile"]
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT INTO screens (id, key, title, text, entities) VALUES (7, 'topup', '', '', '[]')"
        )
        conn.executemany(
            "INSERT INTO buttons (screen_id, row, pos, text, action, visible) VALUES (7, ?, 0, 'b', ?, 1)",
            list(enumerate(old)),
        )
    await asyncio.to_thread(_migrate, f"sqlite+aiosqlite:///{db}", "d5613284f59e")
    with closing(sqlite3.connect(db)) as conn:
        rows = conn.execute(
            "SELECT action FROM buttons WHERE screen_id = 7 ORDER BY row"
        ).fetchall()
    assert [r[0] for r in rows] == [*old[:2], "sys:topup_stars", *old[2:]]

    await upgrade(
        f"sqlite+aiosqlite:///{db}"
    )  # full upgrade to head (a4f19c7e2b60 removes sys:topup_crypto)
    await upgrade(f"sqlite+aiosqlite:///{db}")  # a second run changes nothing
    with closing(sqlite3.connect(db)) as conn:
        rows = conn.execute(
            "SELECT action FROM buttons WHERE screen_id = 7 ORDER BY row"
        ).fetchall()
    assert [r[0] for r in rows] == [
        "sys:topup_cryptobot",
        "sys:topup_stars",
        "sys:topup_sbp",
        "sys:profile",
    ]


async def test_old_invoices_get_a_lifetime_and_users_no_debt(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    await asyncio.to_thread(_migrate, f"sqlite+aiosqlite:///{db}", "d7e4a91b3c58")
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT OR REPLACE INTO settings (key, value) VALUES ('invoice_minutes', '30')"
        )
        conn.execute(
            "INSERT INTO users (id, first_name, balance_cents, ref_earned_cents, blocked, created_at)"
            " VALUES (5, 'u', 100, 0, 0, '2026-01-01 00:00:00')"
        )
        conn.executemany(
            "INSERT INTO topups (user_id, method, amount_cents, status, stars, created_at)"
            " VALUES (5, ?, 1000, ?, 770, ?)",
            [
                ("stars", "pending", "2026-01-01 10:00:00"),
                ("crypto", "failed", "2025-12-01 10:00:00"),
            ],
        )
    await upgrade(f"sqlite+aiosqlite:///{db}")
    with closing(sqlite3.connect(db)) as conn:
        expiry = conn.execute("SELECT method, expires_at FROM topups ORDER BY id").fetchall()
        debt = conn.execute("SELECT debt_cents FROM users").fetchall()
    assert expiry == [("stars", "2026-01-01 10:30:00"), ("crypto", "2025-12-01 10:30:00")]
    assert debt == [(0,)]
    # The old pending stars invoice, payable forever before, expires on the job's next tick.
    engine = create_async_engine(f"sqlite+aiosqlite:///{db}")
    async with engine.begin() as conn, AsyncSession(conn) as session:
        await TopUpRepo(session).expire_stars(datetime(2026, 10, 29))
        await session.commit()
    await engine.dispose()
    with closing(sqlite3.connect(db)) as conn:
        assert conn.execute("SELECT status FROM topups ORDER BY id").fetchall() == [
            ("expired",),
            ("failed",),
        ]


def _topup_screen(db: Path, actions: list[str]) -> None:
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT INTO screens (id, key, title, text, entities) VALUES (7, 'topup', '', '', '[]')"
        )
        conn.executemany(
            "INSERT INTO buttons (screen_id, row, pos, text, action, visible) VALUES (7, ?, 0, 'b', ?, 1)",
            list(enumerate(actions)),
        )


def _actions(db: Path) -> list[str]:
    with closing(sqlite3.connect(db)) as conn:
        rows = conn.execute(
            "SELECT action FROM buttons WHERE screen_id = 7 ORDER BY row"
        ).fetchall()
    return [r[0] for r in rows]


async def test_orbchain_button_is_removed_by_action(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, "e7a3c91d4b58")
    old = ["sys:topup_crypto", "sys:topup_cryptobot", "sys:topup_stars", "sys:profile"]
    _topup_screen(db, old)
    with closing(sqlite3.connect(db)) as conn, conn:  # old history and the switch stay
        conn.execute(
            "INSERT INTO topups (user_id, method, amount_cents, status) VALUES (5, 'crypto', 500, 'failed')"
        )
    await upgrade(url)
    await upgrade(url)  # a second run changes nothing
    assert _actions(db) == old[1:]
    with closing(sqlite3.connect(db)) as conn:
        assert conn.execute("SELECT method, status FROM topups").fetchall() == [
            ("crypto", "failed")
        ]
        rows = conn.execute("SELECT row FROM buttons WHERE screen_id = 7 ORDER BY row").fetchall()
    assert [r[0] for r in rows] == [0, 1, 2]


async def test_orbchain_button_downgrade_puts_it_back_on_top(tmp_path: Path) -> None:
    db = tmp_path / "new.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, "e7a3c91d4b58")
    _topup_screen(db, ["sys:topup_cryptobot", "sys:profile"])
    await upgrade(url)
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, "e7a3c91d4b58")
    assert _actions(db) == ["sys:topup_crypto", "sys:topup_cryptobot", "sys:profile"]


def _stars_state(db: Path) -> tuple[list[tuple], list[tuple], list[str]]:
    with closing(sqlite3.connect(db)) as conn:
        tables = [r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")]
        payments = (
            conn.execute(
                "SELECT charge_id, payer_id, total_amount, status, topup_id FROM stars_payments"
            ).fetchall()
            if "stars_payments" in tables
            else []
        )
        charges = conn.execute("SELECT id, stars_charge_id FROM topups ORDER BY id").fetchall()
        indexes = [r[1] for r in conn.execute("PRAGMA index_list('topups')")]
    return payments, charges, indexes


async def test_stars_payments_migration_backfills_and_rolls_back(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, "a4f19c7e2b60")
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.executemany(
            "INSERT INTO topups (id, user_id, method, amount_cents, status, stars, stars_charge_id)"
            " VALUES (?, 5, 'stars', 1000, ?, 770, ?)",
            [(1, "paid", "ch-1"), (2, "pending", None), (3, "pending", None), (4, "paid", "ch-1")],
        )
    await upgrade(url)
    await upgrade(url)  # a second run changes nothing
    payments, charges, indexes = _stars_state(db)
    assert payments == [("ch-1", 5, 770, "credited", 1), ("ch-1#dup4", 5, 770, "credited", 4)]
    assert charges == [(1, "ch-1"), (2, None), (3, None), (4, "ch-1#dup4")]  # NULLs coexist
    assert "ix_topups_stars_charge_id" in indexes
    with closing(sqlite3.connect(db)) as conn, pytest.raises(sqlite3.IntegrityError):
        conn.execute("UPDATE topups SET stars_charge_id = 'ch-1' WHERE id = 2")
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, "a4f19c7e2b60")
    payments, charges, indexes = _stars_state(db)
    assert payments == [] and "ix_topups_stars_charge_id" not in indexes and len(charges) == 4
    await upgrade(url)
    assert len(_stars_state(db)[0]) == 2


async def test_games_migration_seeds_three_disabled_games(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, "a7d2e5f19c36")
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT INTO users (id, first_name, balance_cents, ref_earned_cents, blocked)"
            " VALUES (5, 'u', 0, 0, 0)"
        )
        conn.execute(
            "INSERT INTO orders (user_id, product_name, price_cents, discount_cents, total_cents,"
            " status, content, stock_fields, ref_bonus_cents) VALUES (5, 'p', 1, 0, 1, 'done', '', '[]', 0)"
        )
    await asyncio.to_thread(_migrate, url, "c8f2a6d9e413")  # a later one deletes the old order
    await asyncio.to_thread(_migrate, url, "c8f2a6d9e413")  # a second run changes nothing
    with closing(sqlite3.connect(db)) as conn:
        games = conn.execute("SELECT kind, title, enabled FROM games ORDER BY sort").fetchall()
        tiers = conn.execute(
            "SELECT t.title, price_cents FROM game_tiers t JOIN games g ON g.id = t.game_id"
            " WHERE g.kind = 'dice' ORDER BY level"
        ).fetchall()
        sources = conn.execute("SELECT source FROM orders").fetchall()
    assert games == [("wheel", "Колесо фортуны", 0), ("dice", "Кости", 0), ("mines", "Сапёр", 0)]
    assert tiers == [("Бронза", 100), ("Серебро", 300), ("Золото", 1000)]
    assert sources == [("shop",)]
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, "a7d2e5f19c36")
    with closing(sqlite3.connect(db)) as conn:
        tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        columns = [r[1] for r in conn.execute("PRAGMA table_info('orders')")]
    assert "games" not in tables and "source" not in columns
