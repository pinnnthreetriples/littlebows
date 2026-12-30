"""What the prizes of «Барабаны» give on average. Pure: the prizes, the worth of a video and the
price are passed in.

A spin draws by the weights of its source (draw.weight_of): a bought try by `paid_weight`, a free or
won one by `weight`. A won try is spun again by the same weights and may win another, so what one
spin wins (stars, videos) grows by 1 / (1 − tries); with `tries` ≥ 1 the chain never ends. A video
is worth what a key of the secret room wins on average (economics.room_average); a discount and a
coupon pay nothing out and count as 0.

`gears`: as if every spin used a round (gears.py) with all of its gears caught, so none ends with
nothing: the empty prize gives its whole chance to the small ones. A round comes once in gears.EVERY
spins, but of whatever tries: the rounds free spins have earned may all go with bought ones, or the
other way round, so each source is judged as if it got them all."""

from collections.abc import Sequence
from dataclasses import dataclass

from shop_bot.db.models.reels import ReelPrize
from shop_bot.services.games.economics import MAX_RTP
from shop_bot.services.games.reels.draw import EMPTY, weight_of
from shop_bot.services.games.reels.gears import small

__all__ = ["FREE", "MAX_RTP", "Average", "average", "returned"]
FREE = "free"  # the source that stands for the day's free try and the won ones


@dataclass(frozen=True)
class Average:
    chances: tuple[float, ...]  # of each prize, in the order given
    hit: float  # the share of spins that win anything
    stars: float  # per spin, as are videos and tries
    videos: float
    tries: float


def _close_coupon(
    prizes: Sequence[ReelPrize], chances: Sequence[float]
) -> tuple[list[float], float]:
    """Moves `coupon` chances into `empty`, returning the adjusted chances and the moved share."""
    moved = sum(c for p, c in zip(prizes, chances, strict=True) if p.kind == "coupon")
    empty = next((i for i, p in enumerate(prizes) if p.kind == EMPTY), None)
    if not moved or empty is None:
        return list(chances), 0.0
    out = [0.0 if p.kind == "coupon" else c for p, c in zip(prizes, chances, strict=True)]
    out[empty] += moved
    return out, moved


def _geared(
    prizes: Sequence[ReelPrize], chances: Sequence[float], coupon_share: float = 0.0
) -> list[float]:
    added = [chance if small(prize) else 0.0 for prize, chance in zip(prizes, chances, strict=True)]
    if coupon_share > 0:
        disc = [i for i, p in enumerate(prizes) if p.kind == "discount" and added[i] > 0]
        if disc:
            total = sum(added[i] for i in disc)
            for i in disc:
                added[i] += coupon_share * added[i] / total
    if not any(added):
        return list(chances)  # nothing for them to add
    lost = [c if p.kind == EMPTY else 0.0 for p, c in zip(prizes, chances, strict=True)]
    more = sum(lost) / sum(added)
    return [c - less + a * more for c, less, a in zip(chances, lost, added, strict=True)]


def average(
    prizes: Sequence[ReelPrize],
    source: str,
    *,
    gears: bool = False,
    coupon_closed: bool = False,
) -> Average:
    """One spin of a try of this `source`. All zeros when no prize has a weight for it."""
    weights = [weight_of(prize, source) for prize in prizes]
    total = sum(weights)
    if not total:
        return Average((0.0,) * len(weights), 0.0, 0.0, 0.0, 0.0)
    chances: Sequence[float] = tuple(weight / total for weight in weights)
    coupon_share = 0.0
    if coupon_closed:
        chances, coupon_share = _close_coupon(prizes, chances)
    chances = tuple(_geared(prizes, chances, coupon_share)) if gears else tuple(chances)
    paired = list(zip(chances, prizes, strict=True))

    def given(kind: str) -> float:
        return sum(chance * prize.amount for chance, prize in paired if prize.kind == kind)

    hit = sum(chance for chance, prize in paired if prize.kind != EMPTY)
    return Average(chances, hit, given("stars"), given("videos"), given("tries"))


def returned(spin: Average, key_stars: float, price: int) -> float | None:
    """What a try gives, the won ones played out, as a share of what a bought one costs
    (`price`); None when they never end."""
    if spin.tries >= 1:
        return None
    return (spin.stars + spin.videos * key_stars) / (1 - spin.tries) / max(price, 1)
