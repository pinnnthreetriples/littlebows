import asyncio
import importlib.util
import sqlite3
from contextlib import closing
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services import seed_data
from tests.unit.test_migrations import _migrate

BEFORE = "c3d8f1a5e692"
REVISION = "c4a7d9e2b815"
MIGRATION = ALEMBIC_INI.parent / "alembic" / "versions" / "c4a7d9e2b815_luck_zone.py"
WHEEL = (0, 1, 1, 2, 2, 3, 5, 10)


def _rows(db: Path, sql: str, *args: object) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql, args).fetchall()


def _columns(db: Path, table: str) -> set[str]:
    return {row[1] for row in _rows(db, f"PRAGMA table_info({table})")}


def _old_database(db: Path) -> None:
    """A shop as it was before: wheel with the removed products' prizes (all «1 video») in two
    tiers, dice with a prize the owner set himself, mines with none; one free play of a player
    at 01:00 Moscow time on Nov 6 (22:00 UTC on Nov 5); a games screen with its Play block."""
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (1, 'a', 0)")
        conn.execute("UPDATE games SET enabled = 0")
        conn.executemany(
            "INSERT INTO game_prizes (tier_id, videos_count, weight) VALUES (?, ?, ?)",
            [(1, 1, 5), (1, 1, 2), (2, 1, 9), (4, 3, 7), (4, 0, 1)],  # tiers 1-3 wheel, 4-6 dice
        )
        conn.execute(
            "INSERT INTO game_plays (user_id, game_id, tier_id, price_cents, free, request_id, "
            "result, created_at, videos_count) "
            "VALUES (1, 1, 2, 0, 1, 'r1', '{}', '2026-11-05 22:00:00', 1)"
        )
        conn.execute("DELETE FROM screens")
        conn.execute(
            "INSERT INTO screens (id, key, title, text, entities) VALUES (7, 'games', 'G', 'g', '[]')"
        )
        conn.executemany(
            "INSERT INTO buttons (screen_id, row, pos, text, action, visible) VALUES (7, ?, 0, ?, ?, 1)",
            [(0, "Играть", "slot:play"), (1, "Назад", "screen:main")],
        )


async def test_the_old_prizes_become_the_defaults_and_the_owners_own_stay(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    _old_database(db)
    await asyncio.to_thread(_migrate, url, REVISION)

    wheel = _rows(
        db,
        "SELECT p.videos_count, p.weight FROM game_prizes p JOIN game_tiers t ON t.id = p.tier_id "
        "JOIN games g ON g.id = t.game_id WHERE g.kind = 'wheel' ORDER BY p.id",
    )
    assert [v for v, _ in wheel] == list(WHEEL)
    assert sum(w for _, w in wheel) == 100
    assert _rows(db, "SELECT title, level, enabled FROM game_tiers WHERE game_id = 1") == [
        ("Призы", 1, 1)
    ]
    assert _rows(db, "SELECT enabled FROM games WHERE kind = 'wheel'") == [(1,)]
    assert _rows(db, "SELECT tier_id FROM game_plays") == [(None,)]  # its tier was removed

    dice_tiers = _rows(db, "SELECT COUNT(*) FROM game_tiers WHERE game_id = 2")
    assert dice_tiers == [(3,)]  # kept: the owner had set a prize
    assert _rows(db, "SELECT videos_count, weight FROM game_prizes WHERE tier_id = 4") == [
        (3, 7),
        (0, 1),
    ]
    assert _rows(db, "SELECT enabled FROM games WHERE kind = 'dice'") == [(0,)]

    mines = _rows(
        db,
        "SELECT p.videos_count FROM game_prizes p JOIN game_tiers t ON t.id = p.tier_id "
        "JOIN games g ON g.id = t.game_id WHERE g.kind = 'mines' ORDER BY p.id",
    )
    assert mines == [(0,), (1,), (3,), (10,)]


async def test_the_schema_the_free_try_of_the_day_and_the_users(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    _old_database(db)
    await asyncio.to_thread(_migrate, url, REVISION)
    assert "price_cents" not in _columns(db, "game_plays") | _columns(db, "game_tiers")
    assert "free_videos" not in _columns(db, "games")
    assert {"prize_id", "day"} <= _columns(db, "game_plays")
    assert {"title", "titles"} <= _columns(db, "game_prizes")
    assert _rows(db, "SELECT day FROM game_plays") == [("2026-11-06",)]  # Moscow date, not UTC
    names = [r[0] for r in _rows(db, "SELECT name FROM sqlite_master WHERE type = 'index'")]
    assert "uq_game_plays_free_day" in names and "uq_game_plays_free" not in names
    today = datetime.now(ZoneInfo("Europe/Moscow")).date().isoformat()
    # nobody is reminded the moment this is deployed
    assert _rows(db, "SELECT game_tries, luck_reminder, luck_reminded_on FROM users") == [
        (0, 1, today)
    ]


async def test_the_games_screen_gets_the_buy_button_once_and_only_with_its_play_block(
    tmp_path: Path,
) -> None:
    db = tmp_path / "prod.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    _old_database(db)
    await asyncio.to_thread(_migrate, url, REVISION)
    buttons = "SELECT row, action FROM buttons WHERE screen_id = 7 ORDER BY row"
    assert _rows(db, buttons) == [(0, "slot:play"), (1, "sys:tries"), (2, "screen:main")]

    other = tmp_path / "owner.db"
    other_url = f"sqlite+aiosqlite:///{other}"
    await asyncio.to_thread(_migrate, other_url, BEFORE)
    with closing(sqlite3.connect(other)) as conn, conn:
        conn.execute("DELETE FROM screens")
        conn.execute(
            "INSERT INTO screens (id, key, title, text, entities) VALUES (7, 'games', 'G', 'g', '[]')"
        )
        conn.execute(
            "INSERT INTO buttons (screen_id, row, pos, text, action, visible) "
            "VALUES (7, 0, 0, 'Моя', 'screen:main', 1)"
        )
    await asyncio.to_thread(_migrate, other_url, REVISION)
    assert _rows(other, buttons) == [(0, "screen:main")]


async def test_downgrade_brings_the_columns_back(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    _old_database(db)
    await asyncio.to_thread(_migrate, url, REVISION)
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert "price_cents" in _columns(db, "game_plays") | _columns(db, "game_tiers")
    assert "free_videos" in _columns(db, "games")
    assert not {"game_tries", "luck_reminder"} & _columns(db, "users")
    assert _rows(db, "SELECT COUNT(*) FROM buttons WHERE action = 'sys:tries'") == [(0,)]


def test_the_migration_holds_the_seeded_default_prizes() -> None:
    spec = importlib.util.spec_from_file_location("luck_zone_migration", MIGRATION)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    assert tuple(module.PRIZES["wheel"]) == seed_data.PRIZES  # the pool every game shares
    assert module.TIER_TITLE == seed_data.TIER_TITLE
    assert tuple(module.BUY_BUTTON) == ("🎟 Купить попытки", "sys:tries")
