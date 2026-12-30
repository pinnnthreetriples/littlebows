"""What the prizes of «Барабаны» give on average. Pure: the prizes, the worth of a video and the
price are passed in.

A spin draws by the weights of its source (draw.weight_of): a bought try by `paid_weight`, a free or
won one by `weight`. A won try is spun again by the same weights and may win another, so what one
spin wins (stars, videos) grows by 1 / (1 − tries); with `tries` ≥ 1 the chain never ends. A video
is worth what a key of the secret room wins on average (economics.room_average); a discount and a
coupon pay nothing out and count as 0.

`gears`: as if every spin used a round (gears.py) with all of its gears caught, whenever gears are
eligible for that state (gears.eligible). Uses the exact runtime functions `draw.open_weights`,
`gears.eligible`, and `gears.extra_weights` so editor limits and runtime probabilities cannot drift."""

from collections.abc import Collection, Sequence
from dataclasses import dataclass

from shop_bot.db.models.reels import ReelPrize
from shop_bot.services.games.chest_rest import COUNT as CHEST_COUNT
from shop_bot.services.games.economics import MAX_RTP
from shop_bot.services.games.reels.draw import EMPTY, open_weights, weight_of
from shop_bot.services.games.reels.gears import eligible, extra_weights

__all__ = [
    "FREE",
    "MAX_RTP",
    "Average",
    "Scenario",
    "average",
    "average_for",
    "outcome_chances",
    "returned",
    "scenarios",
]
FREE = "free"  # the source that stands for the day's free try and the won ones


@dataclass(frozen=True)
class Average:
    chances: tuple[float, ...]  # of each prize, in the order given
    hit: float  # the share of spins that win anything
    stars: float  # per spin, as are videos and tries
    videos: float
    tries: float


@dataclass(frozen=True)
class Scenario:
    """One reachable runtime closure state: archive `gone`, player `held`, and `coupon_closed`."""

    gone: tuple[ReelPrize, ...] = ()
    held: tuple[ReelPrize, ...] = ()
    coupon_closed: tuple[ReelPrize, ...] = ()


def outcome_chances(
    prizes: Sequence[ReelPrize],
    source: str,
    *,
    gone: Collection[ReelPrize] = (),
    held: Collection[ReelPrize] = (),
    coupon_closed: Collection[ReelPrize] = (),
    gears: bool = False,
) -> tuple[float, ...]:
    """Exact runtime prize probabilities for one spin of `source` with 8/8 gears when `gears` is
    True and `gears.eligible` holds."""
    weights = open_weights(prizes, source, gone=gone, held=held)
    if not weights:
        return (0.0,) * len(prizes)
    total = sum(weights)
    chances = [w / total for w in weights]
    if gears and eligible(prizes, weights, source):
        closed_w = sum(weight_of(p, source) for p in coupon_closed if p.kind == "coupon")
        extra = extra_weights(prizes, weights, closed_w)
        extra_sum = sum(extra)
        if extra_sum > 0:
            empty_share = sum(c for p, c in zip(prizes, chances, strict=True) if p.kind == EMPTY)
            chances = [
                (0.0 if p.kind == EMPTY else c) + (e / extra_sum) * empty_share
                for p, c, e in zip(prizes, chances, extra, strict=True)
            ]
    return tuple(chances)


def average_for(
    prizes: Sequence[ReelPrize],
    source: str,
    *,
    gone: Collection[ReelPrize] = (),
    held: Collection[ReelPrize] = (),
    coupon_closed: Collection[ReelPrize] = (),
    gears: bool = False,
) -> Average:
    """One spin of `source` under the given runtime closures (`gone`, `held`, `coupon_closed`)."""
    chances = outcome_chances(
        prizes, source, gone=gone, held=held, coupon_closed=coupon_closed, gears=gears
    )
    if not any(chances):
        return Average(chances, 0.0, 0.0, 0.0, 0.0)
    paired = list(zip(chances, prizes, strict=True))

    def given(kind: str) -> float:
        return sum(chance * prize.amount for chance, prize in paired if prize.kind == kind)

    hit = sum(chance for chance, prize in paired if prize.kind != EMPTY)
    return Average(chances, hit, given("stars"), given("videos"), given("tries"))


def average(
    prizes: Sequence[ReelPrize],
    source: str,
    *,
    gears: bool = False,
    coupon_closed: bool = False,
    discount_closed: bool = False,
) -> Average:
    """One spin of a try of this `source`. All zeros when no prize has a weight for it."""
    closed_kinds = ({"coupon"} if coupon_closed else set()) | (
        {"discount"} if discount_closed else set()
    )
    closed = tuple(p for p in prizes if p.kind in closed_kinds)
    return average_for(prizes, source, held=closed, coupon_closed=closed, gears=gears)


def scenarios(prizes: Sequence[ReelPrize]) -> list[Scenario]:
    """All relevant archive and repeat-coupon closure combinations:
    - coupon open;
    - coupon closed with small discount open (stock >= 3 from one pool);
    - coupon and discounts both closed (stock < 3 or mixed starter/regular pools);
    across full archive and every distinct insufficient-video stock threshold."""
    video_amounts = sorted({p.amount for p in prizes if p.kind == "videos" and p.amount > 0})
    full_stock = max(video_amounts, default=CHEST_COUNT)
    thresholds = sorted({full_stock, 0, CHEST_COUNT - 1, *(amount - 1 for amount in video_amounts)})
    coupons = tuple(p for p in prizes if p.kind == "coupon")
    both = tuple(p for p in prizes if p.kind in ("coupon", "discount"))
    found: list[Scenario] = []
    seen: set[tuple[tuple[int, ...], tuple[int, ...]]] = set()
    for stock in thresholds:
        gone = tuple(p for p in prizes if p.kind == "videos" and p.amount > stock)
        closure_sets: list[tuple[ReelPrize, ...]] = [()]
        if coupons and stock >= CHEST_COUNT:
            closure_sets.append(coupons)
        if both:
            closure_sets.append(both)
        for closed in closure_sets:
            key = (tuple(id(p) for p in gone), tuple(id(p) for p in closed))
            if key not in seen:
                seen.add(key)
                found.append(Scenario(gone=gone, held=closed, coupon_closed=closed))
    return found


def returned(spin: Average, key_stars: float, price: int) -> float | None:
    """What a try gives, the won ones played out, as a share of what a bought one costs
    (`price`); None when they never end."""
    if spin.tries >= 1:
        return None
    return (spin.stars + spin.videos * key_stars) / (1 - spin.tries) / max(price, 1)
