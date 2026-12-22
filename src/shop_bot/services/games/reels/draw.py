"""Which prize a spin of «Барабаны» draws. Pure: the prizes and the randomness are passed in."""

import random
from collections.abc import Collection, Sequence

from shop_bot.db.models.reels import ReelPrize
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.reels.grid import LENGTHS, ROWS, SYMBOLS

EMPTY = "empty"  # the kind of «no win»


def _sound(prize: ReelPrize) -> bool:
    """A win that gives something and has a line to show it with."""
    return (
        prize.amount > 0
        and prize.symbol in SYMBOLS
        and prize.length in LENGTHS
        and prize.rows in ROWS
    )


def drawable(
    prizes: Sequence[ReelPrize],
    stock: int,
    kinds: Collection[str],
    videos_kinds: Collection[str],
) -> list[ReelPrize]:
    """The prizes that can be honoured now: of a kind somebody gives (`kinds`), or empty. A prize
    of a kind in `videos_kinds` also needs the `stock` of the archive to pay all of its amount."""
    return [
        prize
        for prize in prizes
        if prize.kind == EMPTY
        or (
            prize.kind in kinds
            and _sound(prize)
            and (prize.kind not in videos_kinds or prize.amount <= stock)
        )
    ]


def weight_of(prize: ReelPrize, source: str) -> int:
    """A bought try draws by `paid_weight`, any other one by `weight`. Unlike the wheel's, the two
    do not depend on each other: a prize may be only for bought tries."""
    return max((prize.paid_weight if source == BOUGHT else prize.weight) or 0, 0)


def pick(prizes: Sequence[ReelPrize], source: str, rng: random.Random) -> ReelPrize | None:
    """One prize, with probability weight / sum of weights. None when no win can come out for a
    try of this `source`: the caller refuses the spin, so no try is spent on a certain loss."""
    weights = [weight_of(prize, source) for prize in prizes]
    if not any(w for w, prize in zip(weights, prizes, strict=True) if prize.kind != EMPTY):
        return None
    return rng.choices(prizes, weights)[0]
