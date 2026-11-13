"""The draw and the animation parameters. Pure functions: the randomness is passed in, and in
production it is `secrets.SystemRandom()`. The server decides the prize; the animation only
shows it."""

import random
from collections.abc import Sequence
from typing import Any

from shop_bot.db.models.games import GamePrize

KINDS = ("wheel", "dice", "mines")
GEM_BUCKETS = 4


def pick_prize(
    prizes: Sequence[GamePrize], rng: random.Random, weights: Sequence[int] | None = None
) -> GamePrize:
    """One prize, chosen with probability weight / sum of weights. The weights are the prizes'
    own, or `weights` (one per prize, see policy.py). Weights below 1 never win. When none is
    above 0 the empty prize (no videos, no tries) comes out; without one there is nothing to draw."""
    drawn = [max(w, 0) for w in (weights if weights is not None else [p.weight for p in prizes])]
    total = sum(drawn)
    if total <= 0:
        for prize in prizes:
            if not prize.videos_count and not prize.tries_count:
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


def dice_pair(rank: int, n_ranks: int, rng: random.Random) -> tuple[int, int]:
    """Two dice whose sum grows with the rank: the cheapest 2-6, the most expensive 11-12."""
    low = 2 + round(_share(rank, n_ranks) * 9)
    total = rng.randint(low, min(12, low + 4))
    first = rng.randint(max(1, total - 6), min(6, total - 1))
    return first, total - first


def gems(rank: int, n_ranks: int) -> int:
    """Gems found on the mines field, 0 to 3, rising with the rank in four price buckets."""
    return min(GEM_BUCKETS - 1, int(_share(rank, n_ranks) * GEM_BUCKETS))


def animation(
    kind: str, rank: int, n_ranks: int, rng: random.Random, index: int = 0
) -> dict[str, Any]:
    """JSON parameters of the animation. `rank` is the prize's place by value (videos) among the
    tier's `n_ranks` prizes (0 the cheapest); `index` is its place in the tier's list (the
    wheel stops on that segment)."""
    if kind == "wheel":
        return {"segment": index}
    if kind == "dice":
        return {"dice": list(dice_pair(rank, n_ranks, rng))}
    if kind == "mines":
        return {"gems": gems(rank, n_ranks)}
    raise ValueError(f"unknown game kind {kind!r}")
