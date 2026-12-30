"""Repeat coupon guard and centralized coupon deduplication in «Барабаны»
(services/games/reels/shut.py, gears.py, spin.py, game_discount.py)."""

import asyncio
import random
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
from shop_bot.services.games.reels.spin import NothingToWin
from tests.reels_setup import (
    NEARLY_SURE,
    NOW,
    USER,
    count,
    past,
    player,
    prize,
    run,
    setup,
    written,
)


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

    for req_id, expected_source in (("second-bonus", "bonus"), ("second-bought", "bought")):
        blocked = await run(uow, req_id)
        assert (blocked.source, blocked.kind) == (expected_source, "empty")
        made = await uow.reels.spins.of_play(blocked.play_id)
        assert made is not None and made.shut == {str(coupon.id): "coupon"}
    assert await count(uow, WonDiscount) == 1

    later = NOW + timedelta(hours=game_discount.HOURS, minutes=1)
    third = await run(uow, "third", now=later)
    assert third.kind == "coupon"
    assert await count(uow, WonDiscount) == 2


async def test_active_newbie_personal_discount_blocks_coupon_until_used_or_expired(
    uow: Uow,
) -> None:
    coupon = prize("coupon", 20, weight=NEARLY_SURE, paid_weight=NEARLY_SURE)
    await setup(uow, coupon, prize("empty", 0), game_tries=3)
    assert await personal_discount.grant(uow, USER, NOW, personal_discount.SCENARIO) is not None
    await uow.commit()

    blocked = await run(uow, "blocked")
    assert blocked.kind == "empty"
    made = await uow.reels.spins.of_play(blocked.play_id)
    assert made is not None and made.shut == {str(coupon.id): "coupon"}

    after = NOW + timedelta(hours=personal_discount.HOURS, minutes=1)
    opened = await run(uow, "after-expiry", now=after)
    assert opened.kind == "coupon"


async def test_gears_redirect_closed_coupon_weight_to_small_discount(uow: Uow) -> None:
    """With an active coupon and caught=8, closed coupon weight goes to open `discount 25%`
    (never inflates stars and never awards tries, videos, or empty)."""
    prizes = [
        prize("empty", 0, 55_000, 55_000),
        prize("stars", 5, 10_000, 10_000),
        prize("discount", 25, 10_000, 10_000),
        prize("coupon", 20, 20_000, 20_000),
        prize("tries", 1, 5_000, 5_000),
    ]
    # Pure gears.draw: coupon closed -> empty becomes 75_000, coupon_weight=20_000 -> discount=30_000
    rng = random.Random(11)  # noqa: S311 - repeatable
    weights = [75_000, 10_000, 10_000, 0, 5_000]
    drawn = [gears.draw(prizes, weights, 8, rng, coupon_weight=20_000) for _ in range(4_000)]
    added = [d.prize.kind for d in drawn if d is not None and d.added]
    assert set(added) == {"stars", "discount"}
    # Discount share inside added should be ~30_000 / 40_000 = 0.75 (not 0.50)
    assert added.count("discount") / len(added) == pytest.approx(0.75, abs=0.03)

    # Full spin() with active coupon and caught=8
    await setup(
        uow,
        prize("empty", 0, NEARLY_SURE, NEARLY_SURE),
        prize("coupon", 20, NEARLY_SURE, NEARLY_SURE),
        prize("discount", 25, 1, 1),
        prize("tries", 1, 100, 100),
        game_tries=3,
    )
    assert await personal_discount.grant(uow, USER, NOW, personal_discount.SCENARIO) is not None
    offer = (await past(uow, offers=True)).play_id
    await uow.commit()

    won = await run(uow, "gears-spin", catch=Catch(offer, 8))
    assert won.kind == "discount" and won.amount == 25
    assert await count(uow, WonDiscount) == 0


async def test_discount_fallback_blocked_when_archive_short_and_coupon_active(uow: Uow) -> None:
    disc = prize("discount", 25, weight=NEARLY_SURE, paid_weight=NEARLY_SURE)
    await setup(uow, disc, prize("empty", 0), links=2, game_tries=2)
    assert await personal_discount.grant(uow, USER, NOW, personal_discount.SCENARIO) is not None
    await uow.commit()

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


async def test_gears_all_eight_raises_nothing_to_win_when_all_small_prizes_closed(uow: Uow) -> None:
    """When active coupon + <3 videos + stars cap close every small prize, caught=8 refuses with
    NothingToWin (nothing spent, round preserved) instead of awarding tries/videos/empty."""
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

    before = await written(uow)
    with pytest.raises(NothingToWin):
        await run(uow, "strict-spin", catch=Catch(offer, 8))
    assert await written(uow) == before
    assert (await player(uow)).game_tries == 2
    assert await gears.open_round(uow, USER) == offer
    assert await count(uow, WonDiscount) == 0


async def test_no_gear_round_offered_when_no_small_prize_is_open(uow: Uow) -> None:
    await setup(
        uow,
        prize("empty", 0, NEARLY_SURE, NEARLY_SURE),
        prize("coupon", 20),
        prize("stars", 25, 1, 1),
        game_tries=9,
    )
    assert await personal_discount.grant(uow, USER, NOW, personal_discount.SCENARIO) is not None
    await uow.commit()
    results = [await run(uow, f"spin-{n}") for n in range(4)]
    made = await uow.reels.spins.of_play(results[3].play_id)
    assert made is not None and made.offers is False
    assert await gears.open_round(uow, USER) is None


async def test_day_four_streak_upgrades_existing_reels_coupon_to_single_usable_coupon(
    uow: Uow,
) -> None:
    """Player already holds an active 20% Reels coupon and hits Day-4 streak (25%): the weaker 20%
    coupon is deactivated and only ONE usable coupon (25%) remains."""
    coupon = prize("coupon", 20, weight=NEARLY_SURE, paid_weight=NEARLY_SURE)
    await setup(uow, coupon, prize("empty", 0), game_tries=3)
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

    # Player won a 20% Reels coupon yesterday evening (Day 3, still active at NOW on Day 4)
    earlier = NOW - timedelta(hours=13)
    prior_spin = await run(uow, "prior-reels-coupon", now=earlier)
    assert prior_spin.kind == "coupon" and prior_spin.amount == 20
    assert [p.percent for p in await uow.discounts.won_codes(USER, NOW)] == [20]

    # Now Day-4 free spin grants 25% streak coupon and blocks Reels 20% coupon
    res = await run(uow, "day-4-spin", now=NOW)
    made = await uow.reels.spins.of_play(res.play_id)
    assert res.kind == "empty" and made is not None and made.shut == {str(coupon.id): "coupon"}
    usable = await uow.discounts.won_codes(USER, NOW)
    assert [p.percent for p in usable] == [25]
    active = await game_discount.won(uow, USER, NOW)
    assert active is not None and active.percent == 25


async def test_any_active_won_coupon_below_twenty_still_blocks_reels_coupon(uow: Uow) -> None:
    """Any active 24h won coupon (even < 20%, e.g. 15%) blocks drawing a new Reels coupon."""
    coupon = prize("coupon", 20, weight=NEARLY_SURE, paid_weight=NEARLY_SURE)
    await setup(uow, coupon, prize("stars", 5, 1, 1), prize("empty", 0), game_tries=2)
    prior = await past(uow)
    play = await uow.session.get(GamePlay, prior.play_id)
    assert play is not None
    await game_discount.grant(uow, play, 15, NOW)
    await uow.commit()

    blocked = await run(uow, "blocked-by-15")
    made = await uow.reels.spins.of_play(blocked.play_id)
    assert blocked.kind == "empty" and made is not None and made.shut == {str(coupon.id): "coupon"}
    assert [p.percent for p in await uow.discounts.won_codes(USER, NOW)] == [15]
