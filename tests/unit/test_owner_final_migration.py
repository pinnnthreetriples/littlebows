"""zc0ownerfinal: the owner's numbers of 2026-12-21, only where the old defaults still are."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.repos.settings import DEFAULTS

BEFORE, THIS = "zb8salechests", "zc0ownerfinal"
OLD = {"game_week_video_cap": "1", "game_week_video_budget": "20", "withdraw_wager_x": "1"}
TRIES = "SELECT weight FROM game_prizes WHERE tries_count = ? AND videos_count = 0 AND tier_id = ?"
WHEEL = (
    "SELECT t.id FROM game_tiers t JOIN games g ON g.id = t.game_id "
    "WHERE g.kind = 'wheel' ORDER BY t.level, t.id LIMIT 1"
)


def _config(db: Path) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db}")
    return config


def _prepare(db: Path, settings: dict[str, str], tries: tuple[int, int]) -> None:
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.executemany(
            "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", settings.items()
        )
        tier = conn.execute(WHEEL).fetchone()[0]
        conn.execute("DELETE FROM game_prizes WHERE tries_count > 0 AND tier_id = ?", (tier,))
        for n, weight in zip((1, 3), tries, strict=True):
            conn.execute(
                "INSERT INTO game_prizes (tier_id, videos_count, tries_count, discount_pct, "
                "weight, paid_weight, titles) VALUES (?, 0, ?, 0, ?, 10, '{}')",
                (tier, n, weight),
            )


def _read(db: Path) -> tuple[dict[str, str], list[int]]:
    with closing(sqlite3.connect(db)) as conn:
        settings = dict(conn.execute("SELECT key, value FROM settings").fetchall())
        tier = conn.execute(WHEEL).fetchone()[0]
        weights = [conn.execute(TRIES, (n, tier)).fetchone()[0] for n in (1, 3)]
    return settings, weights


async def _base(tmp_path: Path, name: str) -> tuple[Path, Config]:
    db = tmp_path / name
    config = _config(db)
    await asyncio.to_thread(command.upgrade, config, BEFORE)
    return db, config


async def test_the_old_defaults_become_the_owners_numbers_and_come_back(tmp_path: Path) -> None:
    db, config = await _base(tmp_path, "old.db")
    _prepare(db, OLD | {"room_free_cap": "350"}, (50, 5))
    await asyncio.to_thread(command.upgrade, config, THIS)
    settings, weights = _read(db)
    assert {k: settings[k] for k in [*OLD, "room_free_cap"]} == {
        "game_week_video_cap": "3",
        "game_week_video_budget": "0",
        "withdraw_wager_x": "2",
        "room_free_cap": "200",
    }
    assert weights == [35, 20]
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    settings, weights = _read(db)
    assert {k: settings[k] for k in OLD} == OLD and weights == [50, 5]


async def test_the_owners_own_values_stay(tmp_path: Path) -> None:
    db, config = await _base(tmp_path, "own.db")
    own = {"game_week_video_cap": "2", "withdraw_wager_x": "5", "room_free_cap": "300"}
    _prepare(db, own, (40, 5))
    await asyncio.to_thread(command.upgrade, config, THIS)
    settings, weights = _read(db)
    assert {k: settings[k] for k in own} == own
    assert weights == [40, 20]  # only the one still at its old weight moves


def test_the_code_defaults_are_the_owners_numbers() -> None:
    assert [
        DEFAULTS[k]
        for k in (
            "game_week_video_cap",
            "game_week_video_budget",
            "game_day_bonus_cap",
            "withdraw_wager_x",
            "room_free_cap",
            "room_top_deposit",
        )
    ] == ["3", "0", "3", "2", "200", "200"]
