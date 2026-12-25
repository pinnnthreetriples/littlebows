"""The migration that takes the catalog, the copier and referrals out of the bot and turns game
prizes into videos: what it converts, what it removes and what it leaves for the next one."""

import asyncio
import json
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI, upgrade
from tests.unit.test_migrations import _migrate

BEFORE = "a7c4e9b2d813"
REVISION = "c9e5a2d7f481"  # later migrations drop what this one leaves
BUTTON = (
    "INSERT INTO buttons (screen_id, row, pos, text, action, visible) VALUES (?, ?, 0, 'b', ?, 1)"
)
NOTICE = (
    "INSERT INTO auto_notices (title, enabled, screen_key, delay_minutes, audience, stop_on,"
    " promo_kind, promo_value, promo_hours, promo_prefix, timer, code_line, timer_line,"
    " expired_line, used_line, line_entities, fast_first, fast_last, sort)"
    " VALUES (?, 1, ?, 30, 'new', ?, 'percent', 20, 24, 'NEW', 1, 'c', 't', 'e', 'u', '{}', 10, 10, 0)"
)


def _old_shop(db: Path) -> None:
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT INTO users (id, first_name, balance_cents, ref_earned_cents, debt_cents, blocked)"
            " VALUES (1, 'u', 0, 0, 0, 0)"
        )
        conn.execute("UPDATE games SET free_product_id = 5 WHERE kind = 'wheel'")
        conn.executemany(
            "INSERT INTO game_prizes (tier_id, product_id, weight) VALUES (1, ?, ?)",
            [(5, 3), (6, 1)],
        )
        conn.executemany(
            "INSERT INTO game_plays (user_id, game_id, tier_id, product_id, price_cents, free,"
            " request_id, result) VALUES (1, 1, 1, ?, 100, 0, ?, '{}')",
            [(5, "a"), (None, "b")],
        )
        conn.execute("DELETE FROM buttons")  # the earlier migrations' screens, as on a seeded db
        conn.execute("DELETE FROM screens")
        screens = [
            (10, "main"),
            (11, "profile"),
            (12, "catalog"),
            (13, "copier_status"),
            (14, "product"),
            (15, "bought"),
            (16, "referral"),
            (17, "notice:ab12"),
        ]
        conn.executemany(
            "INSERT INTO screens (id, key, title, text, entities) VALUES (?, ?, '', 'text', '[]')",
            screens,
        )
        conn.executemany(
            BUTTON,
            [
                (10, 0, "sys:catalog"),
                (10, 1, "screen:help"),
                (11, 0, "sys:orders"),
                (11, 1, "sys:referral"),
                (11, 2, "sys:profile"),
                (11, 3, "screen:channel_copier"),
                (12, 0, "slot:items"),
                (13, 0, "sys:copier_stop"),
                (17, 0, "sys:catalog"),
                (17, 1, "sys:promo"),
            ],
        )
        conn.executemany(
            "INSERT INTO settings (key, value) VALUES (?, '1')",
            [
                ("ref_percent",),
                ("label_product",),
                ("label_product@de",),
                ("label_product@de_entities",),
                ("per_page",),
                ("video_price_cents",),
            ],
        )
        for title, stop in (("a", ["order", "copier", "topup"]), ("b", []), ("c", ["copier"])):
            conn.execute(NOTICE, (title, f"notice:{title}", json.dumps(stop)))


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


def _columns(db: Path, table: str) -> list[str]:
    return [row[1] for row in _rows(db, f"PRAGMA table_info({table})")]


async def test_prizes_become_videos_and_the_removed_features_leave_the_menus(
    tmp_path: Path,
) -> None:
    db = tmp_path / "prod.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    _old_shop(db)
    await asyncio.to_thread(_migrate, url, REVISION)
    await asyncio.to_thread(_migrate, url, REVISION)  # a second run changes nothing

    assert _rows(db, "SELECT kind, free_videos FROM games ORDER BY id") == [
        ("wheel", 1),
        ("dice", None),
        ("mines", None),
    ]
    assert _rows(db, "SELECT tier_id, videos_count, weight FROM game_prizes ORDER BY id") == [
        (1, 1, 3),
        (1, 1, 1),
    ]
    assert "product_id" not in _columns(db, "game_prizes")
    assert _rows(db, "SELECT videos_count FROM game_plays ORDER BY id") == [(1,), (0,)]
    # What the catalog's tables still hold stays until the migration that drops them.
    assert _rows(db, "SELECT free_product_id FROM games WHERE kind = 'wheel'") == [(5,)]
    assert _rows(db, "SELECT product_id FROM game_plays ORDER BY id") == [(5,), (None,)]

    keys = [key for (key,) in _rows(db, 'SELECT "key" FROM screens ORDER BY id')]
    assert keys == ["main", "profile", "notice:ab12"]
    buttons = _rows(db, "SELECT screen_id, row, action FROM buttons ORDER BY screen_id, row, pos")
    assert buttons == [
        (10, 0, "screen:help"),
        (11, 0, "sys:orders"),
        (11, 1, "sys:profile"),
        (17, 0, "sys:promo"),
    ]
    assert _rows(db, "SELECT key FROM settings") == [("video_price_cents",)]
    stops = _rows(db, "SELECT title, stop_on FROM auto_notices ORDER BY title")
    assert [(title, json.loads(stop)) for title, stop in stops] == [
        ("a", ["order", "topup"]),
        ("b", []),
        ("c", []),
    ]


async def test_downgrade_brings_the_schema_back_with_empty_prizes(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    _old_shop(db)
    await asyncio.to_thread(_migrate, url, REVISION)
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert "product_id" in _columns(db, "game_prizes")
    assert "videos_count" not in _columns(db, "game_prizes")
    assert _rows(db, "SELECT id FROM game_prizes") == []
    assert "free_videos" not in _columns(db, "games")
    assert "videos_count" not in _columns(db, "game_plays")


async def test_a_fresh_database_has_the_default_prizes(tmp_path: Path) -> None:
    """The luck zone migration gives the games their default prize pools (and drops the free
    prize column), the scenarios migration adds the try prizes of the wheel and mines, the
    wheel's two discount sectors come last (it has «5 видео» already), and the six of the dice go
    with their game; they have tests of their own."""
    db = tmp_path / "fresh.db"
    await upgrade(f"sqlite+aiosqlite:///{db}")
    assert "free_videos" not in _columns(db, "games")
    assert _rows(db, "SELECT COUNT(*) FROM game_prizes") == [(18 + 4 + 2 - 6,)]
