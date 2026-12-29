"""Repeat coupon guard in «Барабаны» (services/games/reels/shut.py): a player who already has an
active 24h won coupon or an active newbie personal discount >= 20% cannot draw another coupon (nor
fall back to a coupon from `discount` when the archive has fewer than 3 videos)."""

import asyncio
from datetime import timedelta

import pytest
from sqlalchemy import select

from shop_bot.db.models.discounts import WonDiscount
from shop_bot.db.models.games import GamePlay
from shop_bot.repos.uow import Uow
from shop_bot.services import game_discount, personal_discount
from shop_bot.services.games.daily import day_of
from shop_bot.services.games.reels import gears, limits
from shop_bot.services.games.reels import spin as spin_module
from shop_bot.services.games.reels.gears import Catch
from tests.reels_setup import NEARLY_SURE, NOW, USER, count, past, prize, run, setup


@pytest.fixture(autouse=True)
def own_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(spin_module, "buy_lock", asyncio.Lock())


async def test_active_won_coupon_blocks_repeat_coupon_and_sends_weight_to_empty(uow: Uow) -> None:
    coupon = prize("coupon", 20, weight=NEARLY_SURE, paid_weight=NEARLY_SURE)
    stars = prize("stars", 5, weight=1, paid_weight=1)
    await setup(uow, coupon, stars, prize("empty", 0), bonus_tries=1, game_tries=3)
    first = await run(uow, "first")
    assert first.kind == "coupon"
    assert await count(uow, WonDiscount) == 1

    # While active: bonus and bought spins cannot draw coupon; its weight goes to empty
    for req_id, expected_source in (("second-bonus", "bonus"), ("second-bought", "bought")):
        blocked = await run(uow, req_id)
        assert (blocked.source, blocked.kind) == (expected_source, "empty")
        made = await uow.reels.spins.of_play(blocked.play_id)
        assert made is not None and made.shut == {str(coupon.id): "coupon"}
    assert await count(uow, WonDiscount) == 1

    # Once expired (after 24h): coupon drops again
    later = NOW + timedelta(hours=game_discount.HOURS, minutes=1)
    third = await run(uow, "third", now=later)
    assert third.kind == "coupon"
    assert await count(uow, WonDiscount) == 2


async def test_active_newbie_personal_discount_blocks_coupon_until_used_or_expired(
    uow: Uow,
) -> None:
    coupon = prize("coupon", 20, weight=NEARLY_SURE, paid_weight=NEARLY_SURE)
    await setup(uow, coupon, prize("empty", 0), game_tries=3)
    given = await personal_discount.grant(uow, USER, NOW, personal_discount.SCENARIO)
    assert given is not None
    await uow.commit()

    blocked = await run(uow, "blocked")
    assert blocked.kind == "empty"
    made = await uow.reels.spins.of_play(blocked.play_id)
    assert made is not None and made.shut == {str(coupon.id): "coupon"}

    # Once the newbie discount expires, coupon drops again
    after = NOW + timedelta(hours=personal_discount.HOURS, minutes=1)
    opened = await run(uow, "after-expiry", now=after)
    assert opened.kind == "coupon"


async def test_gears_skip_coupon_when_active_and_pick_other_small_prize(uow: Uow) -> None:
    coupon = prize("coupon", 20, weight=NEARLY_SURE, paid_weight=NEARLY_SURE)
    disc = prize("discount", 25, weight=1, paid_weight=1)
    await setup(uow, prize("empty", 0, NEARLY_SURE, NEARLY_SURE), coupon, disc, game_tries=3)
    given = await personal_discount.grant(uow, USER, NOW, personal_discount.SCENARIO)
    assert given is not None
    offer = (await past(uow, offers=True)).play_id
    await uow.commit()

    won = await run(uow, "gears-spin", catch=Catch(offer, 8))
    assert won.kind == "discount" and won.amount == 25
    assert await count(uow, WonDiscount) == 0


async def test_discount_fallback_blocked_when_archive_short_and_coupon_active(uow: Uow) -> None:
    disc = prize("discount", 25, weight=NEARLY_SURE, paid_weight=NEARLY_SURE)
    await setup(uow, disc, prize("empty", 0), links=2, game_tries=2)
    given = await personal_discount.grant(uow, USER, NOW, personal_discount.SCENARIO)
    assert given is not None
    await uow.commit()

    # Fewer than 3 videos -> sale.start would fail and fall back to _coupon; must be blocked instead
    res = await run(uow, "short-archive")
    assert res.kind == "empty"
    made = await uow.reels.spins.of_play(res.play_id)
    assert made is not None and made.shut == {str(disc.id): "coupon"}
    assert await count(uow, WonDiscount) == 0


async def test_used_coupon_allows_new_coupon(uow: Uow) -> None:
    coupon = prize("coupon", 20, weight=NEARLY_SURE, paid_weight=NEARLY_SURE)
    await setup(uow, coupon, prize("empty", 0), game_tries=2)
    first = await run(uow, "first")
    assert first.kind == "coupon"
    won_row = await uow.session.scalar(select(WonDiscount))
    assert won_row is not None and won_row.promo_id is not None
    promo = await uow.promos.get(won_row.promo_id)
    assert promo is not None
    promo.uses = promo.max_uses or 1
    await uow.commit()

    second = await run(uow, "second")
    assert second.kind == "coupon"
    assert await count(uow, WonDiscount) == 2


async def test_gears_all_eight_falls_back_when_coupon_closes_all_small_prizes(uow: Uow) -> None:
    """Active coupon + <3 videos + stars cap closes every small prize; caught=8 falls back to
    remaining open non-empty prizes instead of deadlocking with NothingToWin."""
    await setup(
        uow,
        prize("empty", 0, NEARLY_SURE, NEARLY_SURE),
        prize("coupon", 20, 10, 10),
        prize("discount", 25, 10, 10),
        prize("stars", 5, 10, 10),
        prize("tries", 1, 1, 1),
        links=2,
        game_tries=2,
    )
    await uow.settings.set(limits.KEYS["week_stars"], "1")
    assert await personal_discount.grant(uow, USER, NOW, personal_discount.SCENARIO) is not None
    offer = (await past(uow, offers=True)).play_id
    await uow.commit()

    won = await run(uow, "fallback-spin", catch=Catch(offer, 8))
    made = await uow.reels.spins.of_play(won.play_id)
    assert won.kind == "tries" and made is not None and made.added is True
    assert await gears.open_round(uow, USER) is None
    assert await count(uow, WonDiscount) == 0


async def test_gears_all_eight_does_not_deadlock_when_every_win_is_closed(uow: Uow) -> None:
    await setup(uow, prize("empty", 0, 10, 10), prize("coupon", 20, 10, 10), game_tries=2)
    assert await personal_discount.grant(uow, USER, NOW, personal_discount.SCENARIO) is not None
    offer = (await past(uow, offers=True)).play_id
    await uow.commit()

    res = await run(uow, "all-closed-spin", catch=Catch(offer, 8))
    made = await uow.reels.spins.of_play(res.play_id)
    assert res.kind == "empty" and made is not None and made.added is False
    assert await gears.open_round(uow, USER) is None


async def test_day_four_streak_coupon_blocks_reels_coupon_on_same_spin(uow: Uow) -> None:
    """On Day 4 of the daily streak (25% coupon), Reels closes its 20% coupon on that same free
    spin so two overlapping 24h coupons are never granted at once."""
    coupon = prize("coupon", 20, weight=NEARLY_SURE, paid_weight=NEARLY_SURE)
    await setup(uow, coupon, prize("empty", 0))
    await uow.settings.set("game_streak_bonus_enabled", "1")
    game = await uow.games.game_by_kind("reels")
    assert game is not None
    for days_ago in (3, 2, 1):
        at = NOW - timedelta(days=days_ago)
        uow.add(
            GamePlay(
                user_id=USER,
                game_id=game.id,
                free=True,
                source="free",
                day=day_of(at),
                request_id=f"streak-d-{days_ago}",
                result={},
                created_at=at,
            )
        )
    await uow.commit()

    res = await run(uow, "day-4-spin")
    made = await uow.reels.spins.of_play(res.play_id)
    assert res.kind == "empty" and made is not None and made.shut == {str(coupon.id): "coupon"}
    coupons = list(await uow.session.scalars(select(WonDiscount)))
    assert [(c.percent, c.play_id) for c in coupons] == [(25, None)]


async def test_small_won_coupon_below_threshold_does_not_block_reels_coupon(uow: Uow) -> None:
    coupon = prize("coupon", 20, weight=NEARLY_SURE, paid_weight=NEARLY_SURE)
    await setup(uow, coupon, prize("stars", 5, 1, 1), prize("empty", 0), game_tries=2)
    prior = await past(uow)
    play = await uow.session.get(GamePlay, prior.play_id)
    assert play is not None
    await game_discount.grant(uow, play, 15, NOW)
    await uow.commit()

    # 15% won coupon < COUPON_MIN (20%) does NOT block drawing a 20% coupon
    first = await run(uow, "below-threshold")
    assert first.kind == "coupon" and first.amount == 20
    # Now an active 20% won coupon DOES block another coupon
    second = await run(uow, "at-threshold")
    made = await uow.reels.spins.of_play(second.play_id)
    assert second.kind == "empty" and made is not None and made.shut == {str(coupon.id): "coupon"}
