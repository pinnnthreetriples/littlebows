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


def without(weights: Sequence[int], blocked: Collection[int], empty: int | None) -> list[int]:
    """The weights with the prizes at the `blocked` positions taken out of the draw. What they
    weighed goes to the prize at `empty`, so every other prize keeps exactly its chance: a limit
    never makes anything else likelier. With no empty prize the others share it."""
    drawn = [0 if i in blocked else weight for i, weight in enumerate(weights)]
    if empty is not None:
        drawn[empty] += sum(weights) - sum(drawn)
    return drawn


def _empty(prizes: Sequence[ReelPrize], weights: Sequence[int]) -> int | None:
    """The position of an empty prize, one with a chance of its own if there is such."""
    empty = [i for i, prize in enumerate(prizes) if prize.kind == EMPTY]
    return next((i for i in empty if weights[i]), empty[0] if empty else None)


def pick(
    prizes: Sequence[ReelPrize],
    source: str,
    rng: random.Random,
    *,
    gone: Collection[ReelPrize] = (),
    held: Collection[ReelPrize] = (),
) -> ReelPrize | None:
    """One prize, with probability weight / sum of weights; the chance of a blocked one goes to
    the empty prize (`without`). `gone`: what cannot be honoured at all (sold out, nobody gives
    it). `held`: what this player may not get now (limits.py, fund.py).

    None means the caller refuses the spin and nothing is spent. That is when no win is left
    that is not `gone`; when a bought try has every such win `held`, as a paid try is never
    spent on a certain loss; and when there is nothing at all to draw. A free or won try whose
    wins are all `held` still spins, onto the empty prize: as with the wheel, a player at a cap
    plays on and the refusal does not tell what the limits are."""
    weights = [weight_of(prize, source) for prize in prizes]
    wins = [
        prize
        for weight, prize in zip(weights, prizes, strict=True)
        if weight and prize.kind != EMPTY and prize not in gone
    ]
    if not wins or (source == BOUGHT and all(prize in held for prize in wins)):
        return None
    blocked = {i for i, prize in enumerate(prizes) if prize in gone or prize in held}
    drawn = without(weights, blocked, _empty(prizes, weights))
    return rng.choices(prizes, drawn)[0] if any(drawn) else None
