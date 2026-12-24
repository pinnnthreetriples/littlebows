"""«Лови шестерёнки»: between two spins of «Барабаны» gears fly out, and each one the player catches
makes a prize of a later spin likelier.

A round is offered after a spin (`ReelSpin.offers`) and waits with no clock until a spin of the same
player uses it, once (`round_of`); a spin that does not name it leaves it alone. Each of the 8 gears
adds 5 percent points to the chance of a prize, all 8 make it sure. They only ever replace an empty
spin: the ordinary draw goes first, and the prize they add is one of the table's own small ones, by
the weights of the same try, open to this player.

The count comes from the page and nobody can check the taps, so everything is judged as if all were
always caught (economics.py). A round offered before the owner switched the gears off is kept."""

import random
from collections.abc import Sequence
from dataclasses import dataclass

from shop_bot.db.models.reels import EMPTY, ReelPrize, ReelSpin
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games.reels.fund import BigPrizes
from shop_bot.services.i18n import mark, t

SWITCH = "reels_gears_enabled"
ALL, STEP = 8, 5  # the gears of a round; the percent points each adds (all of them: a sure prize)
# The plain spins (those that used no round) before the first round ever, and before each later one:
# from LEAST to SURE, every number as likely.
FIRST, LEAST, SURE = 3, 5, 11
EVERY = (LEAST + SURE) // 2 + 1  # one spin of so many uses a round, when each is used at once
SMALL_STARS = 10
GONE = mark("Эти шестерёнки уже не действуют. Попытка не потрачена, крути дальше.")


class GearsGone(Notice):
    """The round the page names is not the player's, was used or never offered: nothing is spent,
    the page asks GET /api/reels again (it gets error "gears_gone")."""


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
    """A prize the gears may add: a few stars, one try, a coupon."""
    if prize.kind == "stars":
        return prize.amount <= SMALL_STARS
    return prize.kind == "coupon" or (prize.kind == "tries" and prize.amount == 1)


def draw(
    prizes: Sequence[ReelPrize], weights: Sequence[int], caught: int, rng: random.Random
) -> Drawn | None:
    """One prize by the `weights` left after the closures (draw.open_weights), with `caught` gears.
    None: all are caught and no small prize is open, so the promise could not be kept."""
    extra = [weight if small(p) else 0 for p, weight in zip(prizes, weights, strict=True)]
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
    """The spin whose round waits for the player; there is never more than one."""
    last = await uow.reels.spins.last_offer(user_id)
    return None if last is None or await uow.reels.spins.round_used(last) else last


async def check(uow: Uow, user_id: int, catch: Catch | None) -> None:
    """Refuses a round the player does not have. Under the spin's locks: of two spins that name one
    round the second is refused."""
    if catch is not None and catch.round != await open_round(uow, user_id):
        raise GearsGone(t(GONE))


async def offer(uow: Uow, user: User, made: ReelSpin, big: BigPrizes, rng: random.Random) -> bool:
    """Whether a round is offered after the spin just `made` (flushed, its prize given)."""
    quiet = made.kind in (EMPTY, "tries", "coupon", "stars") and not big.big(made.kind, made.amount)
    # the day's free try is always spent by now: a spin takes it first
    if not quiet or user.tries_balance <= 0 or not await uow.settings.get_bool(SWITCH):
        return False
    last = await uow.reels.spins.last_offer(user.id)
    if last is None:
        return await uow.reels.spins.plain_since(user.id, 0) >= FIRST
    plain = await uow.reels.spins.plain_since(user.id, last)
    if plain < LEAST or not await uow.reels.spins.round_used(last):
        return False
    return rng.randrange(max(SURE + 1 - plain, 1)) == 0
