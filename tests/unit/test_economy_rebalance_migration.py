"""zb1economy: 8-sector 100..10 000 star room wheel, 10-video jackpot sector, scale-500 paid
weights, 500-star withdraw_min, bought tries staying in `game_tries`, and 10-video deck flow."""

import asyncio
import sqlite3
from contextlib import closing
from datetime import UTC
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.db.models.games import GamePlay, GamePrize
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import deck as deck_module
from shop_bot.services.games import play as play_module
from shop_bot.services.games.economics import (
    MAX_RTP,
    check_live_rtp,
    check_rtp,
    paid_rtp,
    room_average,
)
from shop_bot.services.games.play import play
from shop_bot.services.seed_games_pool import PAID_WEIGHTS, PRIZES, TRY_PAID_WEIGHTS, TRY_PRIZES
from shop_bot.services.seed_wallet import ROOM_SECTORS
from tests.unit.test_games_play import NOW, USER, _rng, _setup

BEFORE, THIS = "zb2antifraud", "zb1economy"
# The room's wheel this migration writes. The shipped one has since lost its two huge sectors
# (zb7roomtop, tests/unit/test_room_top_migration.py).
ZB1_ROOM: tuple[tuple[int, int], ...] = (
    (10000, 2),
    (100, 6800),
    (200, 450),
    (125, 1600),
    (750, 60),
    (150, 900),
    (2500, 28),
    (350, 160),
)
PROD_POOL: tuple[tuple[int, int, int, int], ...] = (
    (0, 0, 0, 28),
    (1, 0, 0, 5),
    (0, 1, 0, 50),
    (0, 3, 0, 5),
    (0, 0, 25, 8),
    (0, 0, 50, 3),
    (5, 0, 0, 1),
)


def _config(db: Path) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db}")
    return config


def _rows(db: Path, sql: str, params: tuple = ()) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql, params).fetchall()


async def _prepare_pool(
    db: Path, pool: tuple[tuple[int, int, int, int], ...], price: int = 25
) -> tuple[Config, int, list[tuple]]:
    config = _config(db)
    await asyncio.to_thread(command.upgrade, config, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT INTO settings (key, value) VALUES ('game_try_price_stars', ?) "
            "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (str(price),),
        )
        row = conn.execute(
            "SELECT t.id FROM game_tiers t JOIN games g ON g.id = t.game_id "
            "WHERE g.kind = 'wheel' ORDER BY t.level, t.id LIMIT 1"
        ).fetchone()
        assert row is not None
        tier_id = row[0]
        conn.execute("DELETE FROM game_prizes WHERE tier_id = ?", (tier_id,))
        for v, tr, d, w in pool:
            conn.execute(
                "INSERT INTO game_prizes (tier_id, videos_count, tries_count, discount_pct, "
                "weight, paid_weight, titles) VALUES (?, ?, ?, ?, ?, ?, '{}')",
                (tier_id, v, tr, d, w, w),
            )
        other = conn.execute(
            "SELECT id, paid_weight FROM game_prizes WHERE tier_id != ? ORDER BY id", (tier_id,)
        ).fetchall()
    return config, tier_id, other


def test_seeded_economy_is_healthy_and_within_rtp_limit() -> None:
    assert len(ROOM_SECTORS) == 6
    assert min(s for s, _ in ROOM_SECTORS) == 100
    assert max(s for s, _ in ROOM_SECTORS) == 750
    assert room_average(ROOM_SECTORS) == pytest.approx(120.9)
    assert room_average(ZB1_ROOM) == pytest.approx(129.6)
    prizes = [
        GamePrize(videos_count=v, tries_count=0, weight=w, paid_weight=pw)
        for (v, w), pw in zip(PRIZES, PAID_WEIGHTS, strict=True)
    ] + [
        GamePrize(videos_count=0, tries_count=t, weight=w, paid_weight=pw)
        for (t, w), pw in zip(TRY_PRIZES, TRY_PAID_WEIGHTS, strict=True)
    ]
    assert all(p.paid_weight >= 1 for p in prizes if p.videos_count > 0)
    rtp = paid_rtp(prizes, ROOM_SECTORS, spin_price=25)
    assert rtp is not None and 0.42 <= rtp <= 0.46 < MAX_RTP  # 120.9 stars a key, not 129.6
    check_rtp(prizes, ROOM_SECTORS, spin_price=25)


async def test_live_seeded_database_passes_rtp_check(uow: Uow) -> None:
    await check_live_rtp(uow)
    assert await uow.settings.get_int("withdraw_min") == 500


async def test_migration_updates_room_paid_weights_and_withdraw_min(tmp_path: Path) -> None:
    seed_pool = tuple((v, 0, 0, w) for v, w in PRIZES) + tuple((0, t, 0, w) for t, w in TRY_PRIZES)
    db = tmp_path / "seed.db"
    config, tier_id, _ = await _prepare_pool(db, seed_pool, price=25)
    await asyncio.to_thread(command.upgrade, config, THIS)
    assert _rows(db, "SELECT id, stars, weight FROM room_sectors ORDER BY id") == [
        (i, s, w) for i, (s, w) in enumerate(ZB1_ROOM, start=1)
    ]
    assert _rows(
        db, "SELECT paid_weight FROM game_prizes WHERE tier_id = ? ORDER BY id", (tier_id,)
    ) == [(pw,) for pw in (*PAID_WEIGHTS, *TRY_PAID_WEIGHTS)]
    assert _rows(db, "SELECT value FROM settings WHERE key = 'withdraw_min'") == [("500",)]
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert _rows(db, "SELECT value FROM settings WHERE key = 'withdraw_min'") == [("100",)]
    assert _rows(db, "SELECT id, stars FROM room_sectors ORDER BY id")[1] == (2, 0)
    # Pre-existing 10-video prize in seed is preserved on downgrade
    assert len(_rows(db, "SELECT id FROM game_prizes WHERE tier_id = ?", (tier_id,))) == len(
        seed_pool
    )


@pytest.mark.parametrize("price", [20, 25])
async def test_migration_adds_ten_videos_and_fits_prod_pool(tmp_path: Path, price: int) -> None:
    """Exact 7-prize prod pool gets the 8th sector (10 videos, weight=1, title=NULL), monotone
    paid_weights >= 1 on every video prize, RTP in 45..49%, check_rtp passes, and downgrade
    restores 7 prizes without touching other tiers."""
    db = tmp_path / f"prod_{price}.db"
    config, tier_id, other_before = await _prepare_pool(db, PROD_POOL, price=price)
    await asyncio.to_thread(command.upgrade, config, THIS)
    got = _rows(
        db,
        "SELECT videos_count, tries_count, discount_pct, weight, paid_weight, title "
        "FROM game_prizes WHERE tier_id = ? ORDER BY id",
        (tier_id,),
    )
    assert len(got) == 8
    ten = next(r for r in got if r[0] == 10)
    assert ten[1] == 0 and ten[2] == 0 and ten[3] == 1 and ten[5] is None
    prizes = [
        GamePrize(videos_count=v, tries_count=tr, discount_pct=d, weight=w, paid_weight=pw)
        for v, tr, d, w, pw, _ in got
    ]
    by_v = {p.videos_count: p.paid_weight for p in prizes if p.videos_count > 0}
    assert all(pw >= 1 for pw in by_v.values())
    assert by_v[10] <= by_v[5] <= by_v[1]
    rtp = paid_rtp(prizes, ZB1_ROOM, spin_price=price)
    assert rtp is not None and 0.45 <= rtp <= 0.49
    check_rtp(prizes, ZB1_ROOM, spin_price=price)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert len(_rows(db, "SELECT id FROM game_prizes WHERE tier_id = ?", (tier_id,))) == 7
    assert (
        _rows(
            db, "SELECT id, paid_weight FROM game_prizes WHERE tier_id != ? ORDER BY id", (tier_id,)
        )
        == other_before
    )


async def test_migration_skips_ten_video_insert_when_present_or_full(tmp_path: Path) -> None:
    # Already has 10-video prize: upgrade adds nothing and downgrade keeps it
    db1 = tmp_path / "has_ten.db"
    pool_with_ten = (*PROD_POOL, (10, 0, 0, 1))
    config1, tier1, _ = await _prepare_pool(db1, pool_with_ten, price=20)
    await asyncio.to_thread(command.upgrade, config1, THIS)
    assert len(_rows(db1, "SELECT id FROM game_prizes WHERE tier_id = ?", (tier1,))) == 8
    await asyncio.to_thread(command.downgrade, config1, BEFORE)
    assert len(_rows(db1, "SELECT id FROM game_prizes WHERE tier_id = ?", (tier1,))) == 8

    # Already has 12 distinct sectors without 10-video: upgrade does not add a 13th
    db2 = tmp_path / "twelve.db"
    twelve = (
        (0, 0, 0, 28),
        (1, 0, 0, 5),
        (2, 0, 0, 4),
        (3, 0, 0, 3),
        (4, 0, 0, 2),
        (5, 0, 0, 1),
        (6, 0, 0, 1),
        (7, 0, 0, 1),
        (0, 1, 0, 10),
        (0, 3, 0, 5),
        (0, 0, 25, 8),
        (0, 0, 50, 3),
    )
    config2, tier2, _ = await _prepare_pool(db2, twelve, price=20)
    await asyncio.to_thread(command.upgrade, config2, THIS)
    got2 = _rows(db2, "SELECT videos_count FROM game_prizes WHERE tier_id = ?", (tier2,))
    assert len(got2) == 12 and (10,) not in got2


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
    user.bonus_tries = 0
    await uow.commit()
    paid = await play(uow, USER, game_id, "bought-1", NOW, _rng(), tz=UTC)
    assert paid.tries == 3
    user = await uow.users.get(USER)
    assert user is not None and (user.bonus_tries, user.game_tries) == (0, 3)


async def test_ten_video_win_deck_gives_ten_keys_and_sold_out_when_short(
    uow: Uow, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(play_module, "buy_lock", asyncio.Lock())
    # 12 videos in archive: paid spin wins 10 videos -> 10 cards in deck -> sell all -> 10 keys
    game_id, _ = await _setup(uow, prizes=((10, 100), (0, 1)), tries=1, links=12)
    uow.session.add(
        GamePlay(
            user_id=USER,
            game_id=game_id,
            videos_count=0,
            free=True,
            source="free",
            day="2026-04-12",
            request_id="f0",
        )
    )
    await uow.commit()
    res = await play(uow, USER, game_id, "win-10", NOW, _rng(), tz=UTC, deck=True)
    assert res.videos == 10 and res.held is True
    row = await uow.games.play_by_id(res.play_id)
    assert row is not None
    cards = await deck_module.cards_json(uow, row)
    assert len(cards) == 10
    answer, settled = await deck_module.choose(
        uow, USER, res.play_id, [c["id"] for c in cards], NOW
    )
    assert settled is True and answer == {"keys": 10, "sold": 10, "kept": 0}


async def test_ten_video_prize_is_sold_out_with_fewer_than_ten_links(
    uow: Uow, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(play_module, "buy_lock", asyncio.Lock())
    game_id, _ = await _setup(uow, prizes=((10, 100), (0, 1)), tries=1, links=9)
    uow.session.add(
        GamePlay(
            user_id=USER,
            game_id=game_id,
            videos_count=0,
            free=True,
            source="free",
            day="2026-04-12",
            request_id="f0",
        )
    )
    await uow.commit()
    with pytest.raises(Notice, match="Призы закончились"):
        await play(uow, USER, game_id, "short-10", NOW, _rng(), tz=UTC, deck=True)
