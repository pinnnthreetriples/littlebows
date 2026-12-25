"""The draw. Pure functions: the randomness is passed in, and in production it is
`secrets.SystemRandom()`. The server decides the prize; the game only shows it."""

import random
from collections.abc import Sequence

from shop_bot.db.models.games import GamePrize

GEM_BUCKETS = 4


def pick_prize(
    prizes: Sequence[GamePrize], rng: random.Random, weights: Sequence[int] | None = None
) -> GamePrize:
    """One prize, chosen with probability weight / sum of weights. The weights are the prizes'
    own, or `weights` (one per prize, see policy.py). Weights below 1 never win. When none is
    above 0 the empty prize (GamePrize.empty) comes out; without one there is nothing to draw."""
    drawn = [max(w, 0) for w in (weights if weights is not None else [p.weight for p in prizes])]
    total = sum(drawn)
    if total <= 0:
        for prize in prizes:
            if prize.empty:
                return prize
        raise ValueError("no prize can be drawn")
    point = rng.randrange(total)
    for prize, weight in zip(prizes, drawn, strict=True):
        point -= weight
        if point < 0:
            return prize
    raise AssertionError("unreachable: the point is below the total weight")


def _share(rank: int, n_ranks: int) -> float:
    """Where the prize stands by value: 0 the lowest, 1 the highest, 0.5 when alone."""
    return rank / (n_ranks - 1) if n_ranks > 1 else 0.5


def price_ranks(prices: dict[int, int]) -> dict[int, int]:
    """Rank by value (0 the lowest; ties by key) of each key of `prices`."""
    ordered = sorted(prices, key=lambda key: (prices[key], key))
    return {key: rank for rank, key in enumerate(ordered)}


def gems(rank: int, n_ranks: int) -> int:
    """The rarity of a prize, 0 to 3, rising with the rank in four price buckets (the gems the
    mines field once showed, hence the name)."""
    return min(GEM_BUCKETS - 1, int(_share(rank, n_ranks) * GEM_BUCKETS))
