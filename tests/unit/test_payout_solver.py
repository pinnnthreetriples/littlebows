"""The paid wheel by two numbers (services/games/payout.py solve): the return and the hit rate."""

import pytest

from shop_bot.db.models.games import GamePrize
from shop_bot.services.errors import Notice
from shop_bot.services.games.payout import TOTAL, Terms, _wheel_rtp, solve

TERMS = Terms(key=120.9 / 20, share=0.05)  # a key is worth 120.9 stars, a play costs 20


def _prize(videos: int = 0, tries: int = 0, discount: int = 0, paid: int = 1) -> GamePrize:
    return GamePrize(
        videos_count=videos, tries_count=tries, discount_pct=discount, weight=1, paid_weight=paid
    )


def _wheel() -> list[GamePrize]:
    """«Пусто», +1, +3, 25 %, 50 %, 1, 5 and 10 videos, with the weights of a stingy wheel."""
    return [
        _prize(paid=754),
        _prize(tries=1, paid=120),
        _prize(tries=3, paid=10),
        _prize(discount=25, paid=70),
        _prize(discount=50, paid=20),
        _prize(videos=1, paid=22),
        _prize(videos=5, paid=3),
        _prize(videos=10, paid=1),
    ]


@pytest.mark.parametrize(("rtp", "hit"), [(0.40, 0.40), (0.50, 0.45), (0.60, 0.50)])
def test_a_preset_gives_its_hit_rate_and_a_return_near_its_own(rtp: float, hit: float) -> None:
    prizes = _wheel()
    weights = solve(prizes, TERMS, rtp, hit)
    assert sum(weights) == TOTAL
    assert weights[0] == round((1 - hit) * TOTAL)  # the rest is «Пусто»
    assert all(w >= 1 for w in weights)  # no prize is lost
    # the weights are whole: one unit of «10 видео» alone is 6 points of return
    assert _wheel_rtp(prizes, weights, TERMS.key) + TERMS.share == pytest.approx(rtp, abs=0.01)


def test_a_bigger_return_gives_more_dear_prizes_and_fewer_cheap_ones() -> None:
    prizes = _wheel()
    low, high = solve(prizes, TERMS, 0.40, 0.45), solve(prizes, TERMS, 0.60, 0.45)
    assert sum(high[5:]) > sum(low[5:])  # videos
    assert high[3] + high[4] < low[3] + low[4]  # discounts
    assert low[0] == high[0]


def test_a_prize_the_owner_keeps_out_of_bought_tries_stays_out() -> None:
    prizes = _wheel()
    prizes[7].paid_weight = 0
    assert solve(prizes, TERMS, 0.50, 0.45)[7] == 0


def test_what_the_prizes_cannot_give_is_refused_with_the_range_they_can() -> None:
    with pytest.raises(Notice, match="от .*% до .*%"):
        solve(_wheel(), TERMS, 0.80, 0.05)  # one win of twenty cannot give that much
    with pytest.raises(Notice, match="Пусто"):
        solve(_wheel()[1:], TERMS, 0.50, 0.45)
    with pytest.raises(Notice, match="дорогие"):
        solve(_wheel()[:5], TERMS, 0.50, 0.45)  # no videos
