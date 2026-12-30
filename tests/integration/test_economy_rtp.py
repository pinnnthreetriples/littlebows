"""Check the editors against integer arithmetic on generated tables, starting from a safe pool."""

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from shop_bot.db.models.games import GamePrize
from shop_bot.services.errors import Notice
from shop_bot.services.games.economics import check_rtp
from shop_bot.services.games.reels.rules import check_money
from shop_bot.services.games.reels.terms import Terms, check_shares
from shop_bot.services.games.tries import cheapest
from tests.reels_setup import prize

# Empty, stars or videos, extra tries. Positive empty and prize weights keep both games playable.
WEIGHTS = st.tuples(st.integers(1, 100), st.integers(1, 100), st.integers(0, 100))
PRICE = st.integers(1, 300)


@settings(max_examples=100, derandomize=True, deadline=None)
@given(free=WEIGHTS, paid=WEIGHTS, stars=PRICE, price=PRICE, extra=st.integers(1, 4))
def test_reel_limits(free, paid, stars, price, extra):
    terms = Terms(0, price, False)
    table = [
        prize(kind, amount, w, p)
        for (kind, amount), w, p in zip(
            (("empty", 0), ("stars", stars), ("tries", extra)), free, paid, strict=True
        )
    ]
    was, now = (terms, []), (terms, table)
    left_free = sum(free) - extra * free[2]
    left_paid = sum(paid) - extra * paid[2]
    # Infinite chains are refused by check_money before it calls check_shares.
    if min(left_free, left_paid) <= 0:
        with pytest.raises(Notice, match="никогда не кончатся"):
            check_money(was, now)
        return
    # E[stars] = stars * weight / (total - extra * try_weight).
    # The 100-pack costs 9/10 of the unit price, so its bound is 765/1000 of that price.
    if 4 * stars * free[1] > price * left_free or 1000 * stars * paid[1] > 765 * price * left_paid:
        with pytest.raises(Notice):
            check_shares(was, now)
        with pytest.raises(Notice):
            check_money(was, now)
    else:
        check_money(was, now)


@settings(max_examples=100, derandomize=True, deadline=None)
@given(weights=WEIGHTS, price=PRICE, key=PRICE, extra=st.integers(1, 4))
def test_pool_limits(weights, price, key, extra):
    table = [
        GamePrize(weight=1, paid_weight=w, videos_count=v, tries_count=n, discount_pct=0)
        for (v, n), w in zip(((0, 0), (1, 0), (0, extra)), weights, strict=True)
    ]
    remaining = sum(weights) - extra * weights[2]

    def check():
        check_rtp(table, [(key, 1)], cheapest(price))

    if remaining <= 0:
        with pytest.raises(Notice, match="бесконечный"):
            check()
    elif 1000 * key * weights[1] > 765 * price * remaining:
        with pytest.raises(Notice, match="превышает"):
            check()
    elif 1000 * key * weights[1] < 765 * price * remaining:
        check()
