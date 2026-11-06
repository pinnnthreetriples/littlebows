"""The migration that DELETES the catalog, copier and referral data and the old orders: what it
removes, what it must keep for video purchases and the balance journal, and the way back."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from tests.unit.test_migrations import _migrate, _up

BEFORE = "c9e5a2d7f481"
REVISION = "e1b7d4a9c352"  # later migrations drop the balance too
ORDER = (
    "INSERT INTO orders (id, user_id, product_id, product_name, price_cents, discount_cents,"
    " total_cents, status, content, ref_bonus_cents, stock_fields, source)"
    " VALUES (?, 1, ?, 'o', 100, 0, 100, 'delivered', '', 0, '[]', ?)"
)
OPS = (
    "INSERT INTO balance_ops (user_id, delta_cents, balance_after_cents, kind, order_id)"
    " VALUES (1, -100, ?, 'purchase', ?)"
)
PLAY = (
    "INSERT INTO game_plays (user_id, game_id, tier_id, product_id, order_id, price_cents, free,"
    " request_id, result) VALUES (1, 1, 1, ?, ?, 0, ?, ?, '{}')"
)


def _old_data(db: Path) -> None:
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT INTO users (id, first_name, balance_cents, ref_earned_cents, debt_cents, blocked)"
            " VALUES (1, 'a', 700, 0, 0, 0)"
        )
        conn.execute(
            "INSERT INTO users (id, first_name, referrer_id, balance_cents, ref_earned_cents,"
            " debt_cents, blocked) VALUES (2, 'b', 1, 50, 5, 0, 0)"
        )
        conn.execute(
            "INSERT INTO products (id, name, description, entities, price_cents, delivery, sort,"
            " active) VALUES (7, 'Товар', '', '[]', 100, 'auto', 0, 1)"
        )
        conn.execute("INSERT INTO stock_items (product_id, content) VALUES (7, 'KEY')")
        conn.execute("INSERT INTO copier_tasks (user_id, source, target) VALUES (1, 's', 't')")
        conn.executemany(
            ORDER,
            [
                (1, 7, "shop"),  # a catalog order
                (2, None, "shop"),  # a catalog order whose product was deleted
                (3, None, "video"),  # videos bought: kept
                (4, None, "game"),  # a video prize: kept
                (5, 7, "game"),  # an old prize that was a product
                (6, None, "game"),  # an old prize whose product was deleted
                (7, None, "video"),  # videos bought whose links were removed since: kept
            ],
        )
        conn.executemany(
            "INSERT INTO video_links (id, url) VALUES (?, ?)",
            [(1, "https://m/1"), (2, "https://m/2")],
        )
        conn.executemany(
            "INSERT INTO video_issues (user_id, link_id, order_id) VALUES (1, ?, ?)",
            [(1, 3), (2, 4)],
        )
        conn.executemany(OPS, [(600, 1), (500, 3)])
        conn.executemany(
            PLAY, [(7, 5, 1, "free-1"), (None, 4, 0, "paid-1"), (None, None, 0, "empty-1")]
        )
        conn.executemany(
            "INSERT INTO settings (key, value) VALUES (?, 'x')",
            [("look_style:items",), ("look_icon:items",), ("look_icon:orders",)],
        )


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


def _columns(db: Path, table: str) -> set[str]:
    return {row[1] for row in _rows(db, f"PRAGMA table_info({table})")}


def _tables(db: Path) -> set[str]:
    return {name for (name,) in _rows(db, "SELECT name FROM sqlite_master WHERE type='table'")}


@pytest.fixture
async def migrated(tmp_path: Path) -> tuple[Path, str]:
    db = tmp_path / "prod.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    _old_data(db)
    await _up(url, REVISION)
    await _up(url, REVISION)  # a second run changes nothing
    return db, url


async def test_the_tables_and_columns_of_the_removed_features_are_gone(
    migrated: tuple[Path, str],
) -> None:
    db, _ = migrated
    assert not {"products", "stock_items", "copier_tasks"} & _tables(db)
    assert not {"referrer_id", "ref_earned_cents"} & _columns(db, "users")
    assert not {"product_id", "stock_fields", "ref_bonus_cents"} & _columns(db, "orders")
    assert "free_product_id" not in _columns(db, "games")
    assert "product_id" not in _columns(db, "game_plays")


async def test_only_video_orders_survive_and_the_journal_keeps_every_row(
    migrated: tuple[Path, str],
) -> None:
    db, _ = migrated
    assert _rows(db, "SELECT id, source FROM orders ORDER BY id") == [
        (3, "video"),
        (4, "game"),
        (7, "video"),
    ]
    assert _rows(db, "SELECT balance_after_cents, order_id FROM balance_ops ORDER BY id") == [
        (600, None),  # the catalog order is gone, the movement stays
        (500, 3),
    ]
    assert _rows(db, "SELECT order_id FROM video_issues ORDER BY id") == [(3,), (4,)]
    assert _rows(db, "SELECT request_id, order_id FROM game_plays ORDER BY id") == [
        ("free-1", None),
        ("paid-1", 4),
        ("empty-1", None),
    ]
    assert _rows(db, "SELECT id, balance_cents FROM users ORDER BY id") == [(1, 700), (2, 50)]
    assert _rows(db, "SELECT key FROM settings ORDER BY key") == [("look_icon:orders",)]


async def test_a_user_still_has_one_free_play_per_game(migrated: tuple[Path, str]) -> None:
    db, _ = migrated
    again = (
        "INSERT INTO game_plays (user_id, game_id, tier_id, price_cents, free, request_id, result)"
        " VALUES (1, 1, 1, 0, ?, ?, '{}')"
    )
    with closing(sqlite3.connect(db)) as conn:
        conn.execute(again, (0, "paid-2"))  # any number of paid plays
        conn.commit()
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(again, (1, "free-2"))  # the free one is already played


async def test_downgrade_brings_the_empty_tables_and_columns_back(
    migrated: tuple[Path, str],
) -> None:
    db, url = migrated
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert {"products", "stock_items", "copier_tasks"} <= _tables(db)
    assert _rows(db, "SELECT id FROM products") == []
    assert {"referrer_id", "ref_earned_cents"} <= _columns(db, "users")
    assert {"product_id", "stock_fields", "ref_bonus_cents"} <= _columns(db, "orders")
    assert "free_product_id" in _columns(db, "games")
    assert "product_id" in _columns(db, "game_plays")
    assert _rows(db, "SELECT id FROM users ORDER BY id") == [(1,), (2,)]
    await _up(url, REVISION)  # and forward again
    assert not {"products", "stock_items", "copier_tasks"} & _tables(db)
