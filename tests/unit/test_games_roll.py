import random
from collections import Counter

import pytest

from shop_bot.db.models.games import GamePrize
from shop_bot.services.games.roll import animation, dice_pair, gems, pick_prize


def seeded(seed: int) -> random.Random:
    return random.Random(seed)  # noqa: S311 - a fixed seed makes the draws repeatable in tests


def _prizes(*weights: int) -> list[GamePrize]:
    return [GamePrize(id=i, tier_id=1, videos_count=i, weight=w) for i, w in enumerate(weights, 1)]


def test_pick_prize_follows_the_weights() -> None:
    rng = seeded(7)
    prizes = _prizes(1, 3, 0)
    drawn = Counter(pick_prize(prizes, rng).id for _ in range(4000))
    assert drawn[3] == 0  # a zero weight never wins
    assert 0.2 < drawn[1] / 4000 < 0.3
    assert 0.7 < drawn[2] / 4000 < 0.8


def test_pick_prize_with_one_candidate_and_with_none() -> None:
    assert pick_prize(_prizes(5), seeded(1)).id == 1
    with pytest.raises(ValueError, match="no prize"):
        pick_prize(_prizes(0, 0), seeded(1))
    with pytest.raises(ValueError, match="no prize"):
        pick_prize([], seeded(1))


def test_the_dice_sum_grows_with_the_price_rank() -> None:
    rng = seeded(3)
    for _ in range(200):
        for rank in range(5):
            a, b = dice_pair(rank, 5, rng)
            assert 1 <= a <= 6 and 1 <= b <= 6
            if rank == 0:
                assert 2 <= a + b <= 6
            if rank == 4:
                assert 11 <= a + b <= 12
    lows = [min(sum(dice_pair(r, 5, rng)) for _ in range(100)) for r in range(5)]
    assert lows == sorted(lows)


def test_gems_are_four_buckets_by_rank() -> None:
    assert [gems(r, 8) for r in range(8)] == [0, 0, 1, 1, 2, 2, 3, 3]
    assert gems(0, 4) == 0 and gems(3, 4) == 3
    assert gems(0, 1) == 2  # a lone prize sits in the middle


def test_animation_params_per_kind() -> None:
    rng = seeded(5)
    assert animation("wheel", 0, 3, rng, index=2) == {"segment": 2}
    assert set(animation("dice", 2, 3, rng)) == {"dice"}
    assert 11 <= sum(animation("dice", 2, 3, rng)["dice"]) <= 12
    for kind in ("mines", "darts"):  # «Сапёр» has its own (test_sapper.py)
        with pytest.raises(ValueError, match=kind):
            animation(kind, 0, 1, rng)
