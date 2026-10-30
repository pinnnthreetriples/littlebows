import asyncio
import sqlite3
from contextlib import closing
from datetime import datetime
from pathlib import Path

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
