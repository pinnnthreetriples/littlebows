"""The fuse of the big star prizes of «Барабаны»: they are paid only out of the stars spent there.

The fund is `reels_fund_pct` percent of the stars its bought tries were bought for, minus the stars they
won, big prizes or not. A try is bought with money (`ReelSpin.cost`) or from the player's account
(`ReelSpin.returned`): a won star left the fund when it was won, so one that comes back for a try fills
it as a paid one does; otherwise the more players play on what they won, the emptier the fund. Neither
counts twice: a spin took one try, and each try has its share of its own pack (spent.py). What free and
won tries win is held by the caps (limits.py) and does not drain it: with many of them it would never
fill.
A prize of stars of `reels_big_stars` or more is big: only a bought try can draw it, and only while the
fund covers the whole of it, the spin's own cost not counted. Admins' spins count in nothing."""

from collections.abc import Sequence
from dataclasses import dataclass

from shop_bot.db.models.reels import ReelPrize
from shop_bot.repos.uow import Uow
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.reels.draw import weight_of

BIG_STARS, FUND_PCT = "reels_big_stars", "reels_fund_pct"


@dataclass(frozen=True)
class BigPrizes:
    """What decides about a big prize now."""

    threshold: int  # stars from which a prize is big; 0: none is, the fuse is off
    fund: int  # stars there are for one, never below 0

    def big(self, kind: str, amount: int) -> bool:
        return kind == "stars" and 0 < self.threshold <= amount

    def payable(self, kind: str, amount: int, source: str) -> bool:
        """Whether a try of this `source` may draw a prize of `amount` of this `kind`."""
        return not self.big(kind, amount) or (source == BOUGHT and amount <= self.fund)


async def _threshold(uow: Uow) -> int:
    return max(await uow.settings.get_int(BIG_STARS), 0)


async def raw(uow: Uow, without: frozenset[int] | None = None) -> int:
    """The fund as it adds up: below 0 while the bought tries have won more than their share."""
    pct = min(max(await uow.settings.get_int(FUND_PCT), 0), 100)
    # Reporting can use the materialized totals. The prize gate always reads the journal.
    spent, paid_out = (
        await uow.reels.spins.money(BOUGHT)
        if without is None
        else await uow.finance.fund_totals(without)
    )
    return spent * pct // 100 - paid_out


async def big_open(uow: Uow) -> BigPrizes:
    """The fund and the threshold now. A spin reads them under its locks; anyone else (the bot's
    screen) gets a figure that the next spin may change."""
    return BigPrizes(await _threshold(uow), max(await raw(uow), 0))


async def big_for(uow: Uow, prizes: Sequence[ReelPrize], source: str) -> BigPrizes:
    """The same for one try. The fund adds up every spin ever made, so it is read only when this try
    has a chance of a big prize; otherwise it is 0 and decides nothing."""
    dry = BigPrizes(await _threshold(uow), 0)
    if source == BOUGHT and any(weight_of(p, BOUGHT) and dry.big(p.kind, p.amount) for p in prizes):
        return await big_open(uow)
    return dry


def closed(big: BigPrizes, prizes: Sequence[ReelPrize], source: str = BOUGHT) -> list[ReelPrize]:
    """The prizes a try of this `source` cannot draw for want of the fund."""
    return [prize for prize in prizes if not big.payable(prize.kind, prize.amount, source)]
