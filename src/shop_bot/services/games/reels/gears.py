"""«Лови шестерёнки»: between two spins of «Барабаны» gears fly out, and each one the player catches
makes a prize of a later spin likelier.

A round is offered after every EVERY-th spin (`ReelSpin.offers`), counted from the spin that offered
the last one, whatever the tries; the first after the player's EVERY-th spin ever. It comes only
after a spin with no show of its own (nothing, a few stars, tries, a coupon) and only to a player who
has a try to spend on it, else after the next spin that fits. A try that very spin brought does not
count: the page knows before the reels start whether gears may come, by the tries he then has. It
waits with no clock until a spin of the same player uses it, once (`round_of`); a spin that does not
name it leaves it alone, and while it waits no other is offered. So of all the spins a player has
made, one of EVERY at most used one.

Each of the 8 gears adds 5 percent points to the chance of a prize, all 8 make it sure. They only
ever replace an empty spin: the ordinary draw goes first, and the prize they add is one of the
table's own small ones, by the weights of the same try, open to this player.

The count comes from the page and nobody can check the taps, and a round earned by one kind of tries
may go with the other, so a try is judged as if its spin always had all the gears (economics.py). A
round offered before the owner switched the gears off is kept."""

import random
from collections.abc import Collection, Sequence
from dataclasses import dataclass

from shop_bot.db.models.reels import EMPTY, ReelPrize, ReelSpin
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.reels.draw import open_weights, weight_of
from shop_bot.services.games.reels.fund import BigPrizes
from shop_bot.services.i18n import mark, t

SWITCH = "reels_gears_enabled"
ALL, STEP = 8, 5  # the gears of a round; the percent points each adds (all of them: a sure prize)
EVERY = 4  # the spins from one offer to the next
SMALL_STARS = 10
SMALL_DISCOUNT = 25
NON_CASH_SMALL = frozenset({"discount", "coupon"})
GONE = mark("Эти шестерёнки уже не действуют. Попытка не потрачена, крути дальше.")
PAUSED = mark("Шестерёнки временно на паузе и сохранены. Попытка не потрачена, крути дальше.")


class GearsGone(Notice):
    """The round the page names is not the player's, was used or never offered: nothing is spent,
    the page asks GET /api/reels again (it gets error "gears_gone")."""


class GearsPaused(Notice):
    """The round still belongs to the player and is not used, but temporary closures suspended
    gears right now: nothing is spent, the round stays open, and the page keeps its caught count
    and reads GET /api/reels again (it gets error "gears_paused")."""


@dataclass(frozen=True)
class Catch:
    """What the player caught in a round: the spin that offered it and the count, 0 to ALL."""

    round: int
    count: int


@dataclass(frozen=True)
class Drawn:
    prize: ReelPrize
    added: bool  # by the gears, in place of an empty one


def small(prize: ReelPrize) -> bool:
    """A prize the gears may add: up to 10 stars, chest discount up to 25%, or a coupon."""
    if prize.kind == "stars":
        return prize.amount <= SMALL_STARS
    if prize.kind == "discount":
        return prize.amount <= SMALL_DISCOUNT
    return prize.kind == "coupon"


def non_cash_small(prize: ReelPrize) -> bool:
    """A non-cash small prize (small chest discount or coupon)."""
    return small(prize) and prize.kind in NON_CASH_SMALL


def _needs_non_cash(prizes: Sequence[ReelPrize], source: str) -> bool:
    """Whether `source` configures a small chest discount (the non-cash sink used when coupons are
    blocked), so simultaneous closure of coupon and discount must pause gears instead of collapsing
    the entire empty weight onto stars."""
    return any(weight_of(p, source) > 0 and p.kind == "discount" and small(p) for p in prizes)


def eligible(prizes: Sequence[ReelPrize], weights: Sequence[int], source: str) -> bool:
    """Whether gears may run on `weights` for `source`.

    When `source` configures a small chest discount, at least one non-cash small prize (discount or
    coupon) must remain open so simultaneous closure of coupon and discount never collapses the
    entire empty weight onto stars. Other tables only require any open small prize."""
    if _needs_non_cash(prizes, source):
        return any(w > 0 and non_cash_small(p) for p, w in zip(prizes, weights, strict=True))
    return any(w > 0 and small(p) for p, w in zip(prizes, weights, strict=True))


def can_offer(
    prizes: Sequence[ReelPrize],
    gone: Collection[ReelPrize],
    held: Collection[ReelPrize],
) -> bool:
    """Whether a gears round may be offered given archive `gone` and `held` closures across every
    active try source (bought and free)."""
    for source in (BOUGHT, "free"):
        if not any(weight_of(p, source) > 0 for p in prizes):
            continue
        weights = open_weights(prizes, source, gone=gone, held=held)
        if weights is not None and not eligible(prizes, weights, source):
            return False
    return True


def paused_by_closure(
    prizes: Sequence[ReelPrize],
    gone: Collection[ReelPrize],
    held: Collection[ReelPrize],
) -> bool:
    """Whether a waiting gears round is temporarily paused because `held` closed all non-cash small
    prizes required by `eligible` (distinct from a table that configures no small prizes)."""
    if not held:
        return False
    for source in (BOUGHT, "free"):
        if not _needs_non_cash(prizes, source):
            continue
        weights = open_weights(prizes, source, gone=gone, held=held)
        if weights is not None and not eligible(prizes, weights, source):
            return True
    return False


def extra_weights(
    prizes: Sequence[ReelPrize], weights: Sequence[int], coupon_weight: int = 0
) -> list[float]:
    extra: list[float] = [
        weight if small(p) else 0 for p, weight in zip(prizes, weights, strict=True)
    ]
    if coupon_weight > 0:
        disc = [i for i, p in enumerate(prizes) if p.kind == "discount" and extra[i] > 0]
        if disc:
            total = sum(extra[i] for i in disc)
            for i in disc:
                extra[i] += coupon_weight * extra[i] / total
    return extra


_extra_weights = extra_weights


def draw(
    prizes: Sequence[ReelPrize],
    weights: Sequence[int],
    caught: int,
    rng: random.Random,
    *,
    coupon_weight: int = 0,
    source: str | None = None,
) -> Drawn | None:
    """One prize by the `weights` left after the closures (draw.open_weights), with `caught` gears.
    `coupon_weight`: closed coupon weight redirected onto open small `discount` prize(s) so stars
    do not inflate when an active coupon blocks repeat coupons.
    None: all are caught and gears cannot honour the promise (no eligible small prize open)."""
    extra = (
        [0.0] * len(prizes)
        if source is not None and not eligible(prizes, weights, source)
        else extra_weights(prizes, weights, coupon_weight)
    )
    if caught >= ALL and not any(extra):
        return None
    prize = rng.choices(prizes, weights)[0]
    if prize.kind != EMPTY or not caught or not any(extra):
        return Drawn(prize, False)
    empty = sum(w for p, w in zip(prizes, weights, strict=True) if p.kind == EMPTY)
    # whole numbers: `caught` × STEP points of all the spins, taken from the empty ones
    if caught < ALL and rng.randrange(100 * empty) >= STEP * caught * sum(weights):
        return Drawn(prize, False)
    return Drawn(rng.choices(prizes, extra)[0], True)


async def open_round(uow: Uow, user_id: int) -> int | None:
    """The spin whose round waits for the player. A player is offered one at a time; only an account
    with spins of its own joined to another's may have had two, and of those the later one counts."""
    last = await uow.reels.spins.last_offer(user_id)
    return None if last is None or await uow.reels.spins.round_used(last) else last


async def check(uow: Uow, user_id: int, catch: Catch | None) -> None:
    """Refuses a round the player does not have. Under the spin's locks: of two spins that name one
    round the second is refused."""
    if catch is not None and catch.round != await open_round(uow, user_id):
        raise GearsGone(t(GONE))


async def spins_left(uow: Uow, user_id: int) -> int | None:
    """How many spins at least until a round may be offered: 1 is the next one. None: the gears are
    switched off."""
    if not await uow.settings.get_bool(SWITCH):
        return None
    return max(EVERY - await uow.reels.spins.since_offer(user_id, EVERY), 1)


async def offer(
    uow: Uow, made: ReelSpin, big: BigPrizes, held: int, *, small_open: bool = True
) -> bool:
    """Whether a round is offered after the spin just `made` (flushed). `held`: the tries the player
    had left once it took its own, before its prize and the day's gift. The day's free try is not
    among them: a spin takes it first. `small_open`: at least one small prize was open."""
    quiet = made.kind in (EMPTY, "tries", "coupon", "stars") and not big.big(made.kind, made.amount)
    if not small_open or not quiet or held <= 0 or not await uow.settings.get_bool(SWITCH):
        return False
    if await uow.reels.spins.since_offer(made.user_id, EVERY) < EVERY:
        return False
    return await open_round(uow, made.user_id) is None
