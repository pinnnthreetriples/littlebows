"""The fuse of the big star prizes of «Барабаны»: they are paid only out of what the game earned.

The fund is `reels_fund_pct` percent of the stars really paid for all its spins (`ReelSpin.cost`),
minus all the stars the game has won its players, big or not. A prize of stars of `reels_big_stars`
or more is big: only a bought try can draw it, and only while the fund covers the whole of it, the
spin's own cost not counted."""

from collections.abc import Sequence
from dataclasses import dataclass

from shop_bot.db.models.reels import ReelPrize
from shop_bot.repos.uow import Uow
from shop_bot.services.games.policy import BOUGHT

BIG_STARS, FUND_PCT = "reels_big_stars", "reels_fund_pct"


@dataclass(frozen=True)
class BigPrizes:
    """What decides about a big prize now."""

    threshold: int  # stars from which a prize is big; 0: none is, the fuse is off
    fund: int  # stars there are for one, never below 0

    def payable(self, kind: str, amount: int, source: str) -> bool:
        """Whether a try of this `source` may draw a prize of `amount` of this `kind`."""
        if kind != "stars" or self.threshold <= 0 or amount < self.threshold:
            return True
        return source == BOUGHT and amount <= self.fund


async def big_open(uow: Uow) -> BigPrizes:
    """The fund and the threshold now. A spin reads them under its locks; anyone else (the page)
    gets a figure that the next spin may change."""
    threshold = max(await uow.settings.get_int(BIG_STARS), 0)
    pct = min(max(await uow.settings.get_int(FUND_PCT), 0), 100)
    paid, paid_out = await uow.reels.money()
    return BigPrizes(threshold, max(paid * pct // 100 - paid_out, 0))


async def closed(uow: Uow, prizes: Sequence[ReelPrize], source: str = BOUGHT) -> list[ReelPrize]:
    """The prizes a try of this `source` cannot draw for want of the fund; also for showing them
    as unavailable outside a spin."""
    big = await big_open(uow)
    return [prize for prize in prizes if not big.payable(prize.kind, prize.amount, source)]
