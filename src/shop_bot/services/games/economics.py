"""What a prize pool gives on average, as the owner sees it in the bot's card and in the Mini App's
editor.

One play gives q = Σw·videos / Σw videos and m = Σw·tries / Σw won tries. A won try is played
again and may win another, so one free try gives q + q·m + q·m² + … = q / (1 − m) videos in the
end. When m ≥ 1 a try wins back at least one try on average: the chain never ends.

With `paid` the same is counted by the weights for bought tries (`paid_weight`): what one play of
a bought try gives (a prize of weight 0 counts as 0 there too). The hidden limits of the free tries (policy.py) are not counted here: they
depend on what each player won lately."""

from collections.abc import Iterable
from dataclasses import dataclass

from shop_bot.db.models.games import GamePrize
from shop_bot.services.games.policy import paid_weight


@dataclass(frozen=True)
class Economics:
    videos_per_play: float  # q
    tries_per_play: float  # m
    videos_per_free_try: float | None  # q / (1 − m); None when the chain never ends

    @property
    def endless(self) -> bool:
        return self.videos_per_free_try is None


def economics(prizes: Iterable[GamePrize], *, paid: bool = False) -> Economics:
    """The averages over all the pool's prizes by their weights (a negative weight counts as 0)."""
    weighted = [(paid_weight(p) if paid else max(p.weight, 0), p) for p in prizes]
    total = sum(w for w, _ in weighted)
    if not total:
        return Economics(0.0, 0.0, 0.0)
    q = sum(w * p.videos_count for w, p in weighted) / total
    m = sum(w * p.tries_count for w, p in weighted) / total
    return Economics(q, m, q / (1 - m) if m < 1 else None)
