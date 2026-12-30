"""What the prizes of «Барабаны» give on average, against numbers counted by hand."""

import pytest

from shop_bot.db.models.reels import ReelPrize
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.reels.economics import average, returned
from tests.reels_setup import prize


def table() -> list[ReelPrize]:
    return [
        prize("empty", 0, weight=70, paid_weight=60),
        prize("stars", 10, weight=20, paid_weight=20),
        prize("videos", 2, weight=10, paid_weight=10),
        prize("tries", 1, weight=0, paid_weight=10),
    ]


def test_each_source_draws_by_its_own_weights() -> None:
    free = average(table(), "free")
    assert free.chances == pytest.approx((0.7, 0.2, 0.1, 0.0))
    assert (free.hit, free.stars, free.videos, free.tries) == pytest.approx((0.3, 2.0, 0.2, 0.0))
    bought = average(table(), BOUGHT)
    assert bought.chances == pytest.approx((0.6, 0.2, 0.1, 0.1))
    assert (bought.hit, bought.stars, bought.videos, bought.tries) == pytest.approx(
        (0.4, 2.0, 0.2, 0.1)
    )


def test_the_return_counts_videos_as_keys_and_plays_won_tries_out() -> None:
    # (2 stars + 0.2 videos × 5 stars) / (1 − 0.1 tries) = 3.3333 stars for a try of 25
    assert returned(average(table(), BOUGHT), 5.0, 25) == pytest.approx(3 / 0.9 / 25)


def test_with_every_gear_caught_no_spin_is_empty() -> None:
    """Rounds earned by one kind of tries may all be used on the other, so each kind is judged as if
    every spin used one. The small prizes share the empty spins by their own weights: 10 stars here
    (tries are not added by gears), and discount <= 25% when present."""
    free = average(table(), "free", gears=True)
    assert free.chances == pytest.approx((0.0, 0.9, 0.1, 0.0))
    assert (free.hit, free.stars, free.videos, free.tries) == pytest.approx((1.0, 9.0, 0.2, 0.0))
    bought = average(table(), BOUGHT, gears=True)
    assert bought.chances == pytest.approx((0.0, 0.8, 0.1, 0.1))  # 0.6 moved to stars 10 alone
    assert sum(bought.chances) == pytest.approx(1.0)
    with_disc = [
        prize("empty", 0, paid_weight=60),
        prize("stars", 10, paid_weight=20),
        prize("discount", 25, paid_weight=10),
        prize("tries", 1, paid_weight=10),
    ]
    geared = average(with_disc, BOUGHT, gears=True)
    assert geared.chances == pytest.approx((0.0, 0.6, 0.3, 0.1))  # 0.6 moved as 2 to 1
    nothing_small = [prize("empty", 0), prize("stars", 11), prize("videos", 1)]
    assert average(nothing_small, "free", gears=True) == average(nothing_small, "free")


def test_discounts_and_coupons_are_worth_nothing() -> None:
    prizes = [prize("discount", 90), prize("coupon", 90)]
    spin = average(prizes, BOUGHT)
    assert spin.hit == 1.0
    assert returned(spin, 100.0, 25) == 0.0


def test_tries_that_never_end_have_no_return() -> None:
    prizes = [prize("empty", 0, paid_weight=1), prize("tries", 2, paid_weight=1)]
    assert returned(average(prizes, BOUGHT), 5.0, 25) is None


def test_no_weight_no_prizes_give_nothing() -> None:
    assert average([], BOUGHT).hit == 0
    spin = average([prize("stars", 5, weight=1, paid_weight=0)], BOUGHT)
    assert spin.chances == (0.0,) and returned(spin, 5.0, 25) == 0


def test_coupon_closed_moves_coupon_to_empty_and_gears_redirect_to_small_discount() -> None:
    prizes = [
        prize("empty", 0, weight=50),
        prize("stars", 5, weight=20),
        prize("discount", 25, weight=10),
        prize("coupon", 20, weight=20),
    ]
    plain = average(prizes, "free", coupon_closed=True)
    assert plain.chances == pytest.approx((0.7, 0.2, 0.1, 0.0))
    assert plain.hit == pytest.approx(0.3)
    # With gears: coupon share (0.2) goes to discount 25 inside extra -> 20:30 split of 0.7 empty
    geared = average(prizes, "free", gears=True, coupon_closed=True)
    assert geared.chances == pytest.approx((0.0, 0.2 + 0.7 * 0.4, 0.1 + 0.7 * 0.6, 0.0))
    assert sum(geared.chances) == pytest.approx(1.0)
    # Without an open small discount, stars absorbs the whole empty + closed-coupon share
    no_disc = [p for p in prizes if p.kind != "discount"]
    inflated = average(no_disc, "free", gears=True, coupon_closed=True)
    assert inflated.chances == pytest.approx((0.0, 1.0, 0.0))


def test_terms_share_uses_worst_case_of_coupon_open_and_closed() -> None:
    from shop_bot.services.games.reels.terms import Terms

    # Without discount 25, coupon open gives 2.5 stars/25 = 10%, coupon closed gives 5 stars/25 = 20%
    prizes = [
        prize("empty", 0, weight=50),
        prize("stars", 5, weight=25),
        prize("coupon", 20, weight=25),
    ]
    terms = Terms(key_stars=50.0, price=25, gears=True)
    assert terms.share(prizes, "free") == pytest.approx(0.20)
    plain_terms = Terms(key_stars=50.0, price=25, gears=False)
    assert plain_terms.share(prizes, "free") == pytest.approx(0.05)
