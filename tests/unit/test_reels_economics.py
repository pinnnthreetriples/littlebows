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
    # When coupon AND discounts are both closed on a table with a configured small discount,
    # gears are suspended so stars never inflate to 100%
    both = average(prizes, "free", gears=True, coupon_closed=True, discount_closed=True)
    assert both.chances == pytest.approx((0.8, 0.2, 0.0, 0.0))
    # A table with NO small discount configured falls back to stars in both runtime and economics,
    # so the editor sees the true 100% star share if an owner tries to build such a table
    no_disc = [p for p in prizes if p.kind != "discount"]
    stars_only = average(no_disc, "free", gears=True, coupon_closed=True)
    assert stars_only.chances == pytest.approx((0.0, 1.0, 0.0))


def test_terms_share_uses_worst_case_across_all_closure_scenarios() -> None:
    from shop_bot.services.games.reels.terms import Terms

    # Coupon closed with small discount open raises EV slightly above coupon open
    with_disc = [
        prize("empty", 0, weight=50),
        prize("stars", 5, weight=20),
        prize("discount", 25, weight=10),
        prize("coupon", 20, weight=20),
    ]
    t = Terms(key_stars=50.0, price=25, gears=True)
    open_ev = 5 * (0.2 + 0.5 * (20 / 50)) / 25
    closed_ev = 5 * (0.2 + 0.7 * (20 / 50)) / 25
    assert closed_ev > open_ev
    assert t.share(with_disc, "free") == pytest.approx(closed_ev)

    # Stars-only table (no non-cash small prizes configured) keeps gears active and sees 100% stars
    stars_only = [prize("empty", 0, weight=50), prize("stars", 5, weight=50)]
    assert t.share(stars_only, "free") == pytest.approx(5 / 25)

    # Insufficient videos (stock=0) when key_stars=0 moves 0-value videos to empty -> gears turn into stars
    low_key = [
        prize("empty", 0, weight=50),
        prize("stars", 5, weight=25),
        prize("videos", 1, weight=25),
    ]
    zero_key = Terms(key_stars=0.0, price=25, gears=True)
    assert zero_key.share(low_key, "free") == pytest.approx(5 / 25)
    plain_terms = Terms(key_stars=50.0, price=25, gears=False)
    assert plain_terms.share(with_disc, "free") == pytest.approx(5 * 0.2 / 25)
