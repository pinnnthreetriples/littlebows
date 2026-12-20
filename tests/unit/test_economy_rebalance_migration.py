"""zb1economy: 8-sector 100..10 000 star room wheel, balanced paid weights, 500-star withdraw_min,
and bought spins keeping won tries in `game_tries` instead of `bonus_tries`."""

import asyncio
import sqlite3
from contextlib import closing
from datetime import UTC
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.db.models.games import GamePrize
from shop_bot.repos.uow import Uow
from shop_bot.services.games import play as play_module
from shop_bot.services.games.economics import MAX_RTP, check_live_rtp, paid_rtp, room_average
from shop_bot.services.games.play import play
from shop_bot.services.seed_games_pool import PAID_WEIGHTS, PRIZES, TRY_PAID_WEIGHTS, TRY_PRIZES
from shop_bot.services.seed_wallet import ROOM_SECTORS
from tests.unit.test_games_play import NOW, USER, _rng, _setup

BEFORE, THIS = "zadiscorddrop", "zb1economy"


def _config(db: Path) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db}")
    return config


def _rows(db: Path, sql: str, params: tuple = ()) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql, params).fetchall()


def test_seeded_economy_is_healthy_and_within_rtp_limit() -> None:
    assert len(ROOM_SECTORS) == 8
    assert min(s for s, _ in ROOM_SECTORS) == 100
    assert max(s for s, _ in ROOM_SECTORS) == 10_000
    assert room_average(ROOM_SECTORS) == pytest.approx(129.6)
    prizes = [
        GamePrize(videos_count=v, tries_count=0, weight=w, paid_weight=pw)
        for (v, w), pw in zip(PRIZES, PAID_WEIGHTS, strict=True)
    ] + [
        GamePrize(videos_count=0, tries_count=t, weight=w, paid_weight=pw)
        for (t, w), pw in zip(TRY_PRIZES, TRY_PAID_WEIGHTS, strict=True)
    ]
    rtp = paid_rtp(prizes, ROOM_SECTORS, spin_price=25)
    assert rtp is not None and 0.40 <= rtp <= 0.55 < MAX_RTP


async def test_live_seeded_database_passes_rtp_check(uow: Uow) -> None:
    await check_live_rtp(uow)
    assert await uow.settings.get_int("withdraw_min") == 500


async def test_migration_updates_room_paid_weights_and_withdraw_min(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    config = _config(db)
    await asyncio.to_thread(command.upgrade, config, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        row = conn.execute(
            "SELECT t.id FROM game_tiers t JOIN games g ON g.id = t.game_id "
            "WHERE g.kind = 'wheel' ORDER BY t.level, t.id LIMIT 1"
        ).fetchone()
        assert row is not None
        tier_id = row[0]
        conn.execute("DELETE FROM game_prizes WHERE tier_id = ?", (tier_id,))
        for videos, weight in PRIZES:
            conn.execute(
                "INSERT INTO game_prizes (tier_id, videos_count, tries_count, discount_pct, "
                "weight, paid_weight, titles) VALUES (?, ?, 0, 0, ?, ?, '{}')",
                (tier_id, videos, weight, weight),
            )
        for tries, weight in TRY_PRIZES:
            conn.execute(
                "INSERT INTO game_prizes (tier_id, videos_count, tries_count, discount_pct, "
                "weight, paid_weight, titles) VALUES (?, 0, ?, 0, ?, ?, '{}')",
                (tier_id, tries, weight, weight),
            )
    await asyncio.to_thread(command.upgrade, config, THIS)
    assert _rows(db, "SELECT id, stars, weight FROM room_sectors ORDER BY id") == [
        (i, s, w) for i, (s, w) in enumerate(ROOM_SECTORS, start=1)
    ]
    assert _rows(
        db, "SELECT paid_weight FROM game_prizes WHERE tier_id = ? ORDER BY id", (tier_id,)
    ) == [(pw,) for pw in (*PAID_WEIGHTS, *TRY_PAID_WEIGHTS)]
    assert _rows(db, "SELECT value FROM settings WHERE key = 'withdraw_min'") == [("500",)]
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert _rows(db, "SELECT value FROM settings WHERE key = 'withdraw_min'") == [("100",)]
    assert _rows(db, "SELECT id, stars FROM room_sectors ORDER BY id")[1] == (2, 0)


async def test_migration_fits_prod_pool_at_20_stars_keeping_five_videos_winnable(
    tmp_path: Path,
) -> None:
    """Matches the live production pool (spin_price=20, discounts 25%/50%, 5 videos=1) and
    verifies target ~47% RTP, 5 videos remaining > 0, and downgrade leaving non-wheel tiers alone."""
    db = tmp_path / "prod_real.db"
    config = _config(db)
    await asyncio.to_thread(command.upgrade, config, BEFORE)
    prod_pool = (
        (0, 0, 0, 28),
        (1, 0, 0, 5),
        (0, 1, 0, 50),
        (0, 3, 0, 5),
        (0, 0, 25, 8),
        (0, 0, 50, 3),
        (5, 0, 0, 1),
    )
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT INTO settings (key, value) VALUES ('game_try_price_stars', '20') "
            "ON CONFLICT(key) DO UPDATE SET value = '20'"
        )
        tier_id = conn.execute(
            "SELECT t.id FROM game_tiers t JOIN games g ON g.id = t.game_id "
            "WHERE g.kind = 'wheel' ORDER BY t.level, t.id LIMIT 1"
        ).fetchone()[0]
        conn.execute("DELETE FROM game_prizes WHERE tier_id = ?", (tier_id,))
        for v, tr, d, w in prod_pool:
            conn.execute(
                "INSERT INTO game_prizes (tier_id, videos_count, tries_count, discount_pct, "
                "weight, paid_weight, titles) VALUES (?, ?, ?, ?, ?, ?, '{}')",
                (tier_id, v, tr, d, w, w),
            )
        other_before = conn.execute(
            "SELECT id, paid_weight FROM game_prizes WHERE tier_id != ? ORDER BY id", (tier_id,)
        ).fetchall()
    await asyncio.to_thread(command.upgrade, config, THIS)
    got = _rows(
        db,
        "SELECT videos_count, tries_count, discount_pct, weight, paid_weight "
        "FROM game_prizes WHERE tier_id = ? ORDER BY id",
        (tier_id,),
    )
    prizes = [
        GamePrize(videos_count=v, tries_count=tr, discount_pct=d, weight=w, paid_weight=pw)
        for v, tr, d, w, pw in got
    ]
    five = next(p for p in prizes if p.videos_count == 5)
    assert five.paid_weight == 1
    rtp = paid_rtp(prizes, ROOM_SECTORS, spin_price=20)
    assert rtp is not None and 0.44 <= rtp <= 0.50
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert (
        _rows(
            db, "SELECT id, paid_weight FROM game_prizes WHERE tier_id != ? ORDER BY id", (tier_id,)
        )
        == other_before
    )


async def test_bought_spin_won_tries_stay_in_bought_balance(
    uow: Uow, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(play_module, "buy_lock", asyncio.Lock())
    game_id, tier_id = await _setup(uow, prizes=((2, 1),), tries=1, links=10)
    await uow.games.add_prize(tier_id, 0, 1_000_000, tries_count=3)
    await uow.commit()
    await play(uow, USER, game_id, "free-1", NOW, _rng(), tz=UTC)
    user = await uow.users.get(USER)
    assert user is not None and (user.bonus_tries, user.game_tries) == (3, 1)
    # Drain bonus tries so the next play spends the bought try
    user.bonus_tries = 0
    await uow.commit()
    paid = await play(uow, USER, game_id, "bought-1", NOW, _rng(), tz=UTC)
    assert paid.tries == 3
    user = await uow.users.get(USER)
    assert user is not None and (user.bonus_tries, user.game_tries) == (0, 3)
