"""The terms «Барабаны» take from the rest of the games, and how much their tries may give by them.

A try is worth the stars it wins and the keys its videos are sold for, so the price of a try and
the wheel of the secret room move it as much as the reels' own prizes do. A bought try may give
back MAX_RTP of what was paid for it at most, in the pack with the biggest discount too (tries.py):
LIMITS says how much of a single try's price that is. A free or won one may give MAX_FREE of that
price: a guard against a slip of the hand. Both are counted with all the gears in every spin, while
the gears are on (economics.py), and without the limits and the fund: a prize they hold back comes
out empty, or small when the spin has all its gears.

Every editor that moves any of it (reels/editor.py, games/editor.py, room_editor.py) first calls
`hold`: two edits at once, each fine by itself, would else pass together."""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass

from shop_bot.db.models.reels import ReelPrize
from shop_bot.repos.settings import DEFAULTS
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games.economics import MAX_RTP, room_average
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.reels import fund, gears
from shop_bot.services.games.reels.economics import FREE, average_for, returned, scenarios
from shop_bot.services.games.tries import BEST_OFF, cheapest

SWITCH = "reels_enabled"
PRICE = "game_try_price_stars"
MAX_FREE = 0.25
LIMITS = {BOUGHT: cheapest(MAX_RTP), FREE: MAX_FREE}  # of a single try's price
BIG_PACK = (
    f"в самом большом наборе попытка дешевле на {BEST_OFF}%, и там это уже {MAX_RTP * 100:.0f}%"
)
SLACK = 1e-9  # a share this much over its limit is a rounding, not a slip
# What a star is taken to be worth, in cents, where a dollar price is told beside the stars': by the
# two prices a try starts with, 50 cents or 25 stars.
STAR_CENTS = int(DEFAULTS["game_try_price_cents"]) / int(DEFAULTS[PRICE])
CHECKED = (PRICE, SWITCH, gears.SWITCH, fund.BIG_STARS)  # what the editors' checks read
GENEROUS = {
    BOUGHT: "Нельзя: в «Барабанах» купленная попытка стала бы возвращать {share:.1f}% своей "
    f"цены{{gears}}, а можно не больше {{limit:.0f}}%: {BIG_PACK}. Сначала уменьшите там призы или "
    "выключите игру.",
    FREE: "Нельзя: в «Барабанах» бесплатная попытка стала бы приносить {share:.1f}% цены "
    "попытки{gears}, а можно не больше {limit:.0f}%. Сначала уменьшите там призы или выключите игру.",
}
ALL_CAUGHT = " (если все шестерёнки есть в каждом прокруте)"


@dataclass(frozen=True)
class Terms:
    key_stars: float  # the average stars of a key of the secret room
    price: int  # of a try, in stars
    gears: bool  # they are on

    def share(self, prizes: Sequence[ReelPrize], source: str) -> float | None:
        """What a try of this `source` gives at most, of the price; None: won tries never end.
        Takes the maximum across all reachable runtime closure scenarios (coupon open, coupon
        closed, coupon + discounts closed, insufficient videos, and mixed pools)."""
        worst: float | None = None
        for case in scenarios(prizes):
            avg = average_for(
                prizes,
                source,
                gone=case.gone,
                held=case.held,
                coupon_closed=case.coupon_closed,
                gears=self.gears,
            )
            value = returned(avg, self.key_stars, self.price)
            if value is None:
                return None
            worst = value if worst is None else max(worst, value)
        return worst


def cheap_dollars(terms: Terms, prizes: Sequence[ReelPrize], cents: int) -> float | None:
    """What a try bought for `cents` gives back at most, of that price, by STAR_CENTS, when it is
    over the limit; else None (also when won tries never end). Only to warn: the limits go by the
    price in stars. A pack takes the same percent off both prices, so the limit is the same."""
    share = terms.share(prizes, BOUGHT)
    if share is None:
        return None
    back = share * terms.price * STAR_CENTS / max(cents, 1)
    return back if back > LIMITS[BOUGHT] else None


async def terms_now(uow: Uow) -> Terms:
    sectors = [(s.stars, s.weight) for s in await uow.wallet.sectors()]
    price, on = await uow.settings.get_int(PRICE), await uow.settings.get_bool(gears.SWITCH)
    return Terms(room_average(sectors), price, on)


async def hold(uow: Uow) -> None:
    """From here on this is the only writer of the database, and what the checks read is what is
    there now, though the session may have read it before. Before the first read of an edit."""
    await uow.flush()
    await uow.video_starter.lock(0)
    for key in CHECKED:
        await uow.settings.get(key, fresh=True)


def check_shares(
    was: tuple[Terms, Sequence[ReelPrize]],
    now: tuple[Terms, Sequence[ReelPrize]],
    refusals: Mapping[str, str] = GENEROUS,
) -> None:
    """Refuses a change that takes a try over its limit; one that brings it down passes, though it
    may still be over. Tries that never end are not judged here (rules.py)."""
    for source, limit in LIMITS.items():
        before, after = (terms.share(prizes, source) for terms, prizes in (was, now))
        if before is None or after is None:
            continue
        if after > limit + SLACK and after > before + SLACK:
            told = ALL_CAUGHT if now[0].gears else ""
            raise Notice(refusals[source].format(share=after * 100, limit=limit * 100, gears=told))


async def check_terms(
    uow: Uow, *, sectors: list[tuple[int, int]] | None = None, price: int | None = None
) -> None:
    """Refuses a new room wheel or price of a try that makes a try of the working game worth too
    much. Called by the editors of those two before they write, after `hold`."""
    if not await uow.settings.get_bool(SWITCH):
        return
    prizes, was = await uow.reels.prizes.all(), await terms_now(uow)
    now = Terms(
        was.key_stars if sectors is None else room_average(sectors),
        was.price if price is None else price,
        was.gears,
    )
    check_shares((was, prizes), (now, prizes))
