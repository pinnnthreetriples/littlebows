"""The jackpot's arithmetic (services/games/jackpot.py Rules): the fee, its split between the pool
and the reserve, the cap, and the start after a win."""

from shop_bot.services.games.jackpot import Rules

RULE = Rules(enabled=True, fee_pct=5, odds=5000, seed=1000, least=1000, cap=20_000, reserve_pct=20)


def test_the_fee_is_a_share_of_the_price_in_whole_stars() -> None:
    assert [RULE.fee(stars) for stars in (20, 25, 30, 100, 0)] == [1, 1, 2, 5, 0]


def test_a_fee_is_split_while_the_reserve_is_short_of_the_seed() -> None:
    assert RULE.add(1000, 0, 5) == (1004, 1)  # 20% of 5 put aside
    assert RULE.add(1000, 0, 1) == (1001, 0)  # a share smaller than a star stays in the pool
    assert RULE.add(1000, 1000, 5) == (1005, 1000)  # the reserve is full: all of it to the pool


def test_the_pool_stops_at_the_cap_and_the_rest_is_kept() -> None:
    assert RULE.add(19_999, 1000, 5) == (20_000, 1004)


def test_after_a_win_the_pool_starts_from_the_reserve() -> None:
    assert RULE.restart(1500) == (1000, 500)
    assert RULE.restart(200) == (200, 0)  # two wins in a row: what there is, never below zero
    assert RULE.restart(0) == (0, 0)


def test_nothing_is_made_or_lost_over_many_plays() -> None:
    pool, reserve, fees, paid = 1000, 0, 0, 0
    for n in range(1, 30_001):
        fee = RULE.fee(20)
        fees += fee
        pool, reserve = RULE.add(pool, reserve, fee)
        if n % 3000 == 0 and pool >= RULE.least:  # a win
            paid += pool
            pool, reserve = RULE.restart(reserve)
        assert pool >= 0 and reserve >= 0
    assert pool + reserve == 1000 + fees - paid
