"""The prizes a spin of «Барабаны» cannot draw now, and why (kept on the spin for the statistics)."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, tzinfo

from shop_bot.db.models.reels import ReelPrize
from shop_bot.repos.uow import Uow
from shop_bot.services.games.reels import fund, limits
from shop_bot.services.games.reels.draw import weight_of


@dataclass(frozen=True)
class Shut:
    """`archive`: the archive cannot pay the videos (or nobody gives the prize); `cap`: over a cap
    of free and won tries; `big`: a big one the fund cannot pay. `rules`: which prizes are big."""

    archive: list[ReelPrize]
    cap: list[ReelPrize]
    big: list[ReelPrize]
    rules: fund.BigPrizes

    @property
    def held(self) -> list[ReelPrize]:
        """What this player may not get with this try, though the shop could give it."""
        return self.cap + self.big

    def reasons(self, source: str) -> dict[str, str]:
        """{prize id: «archive» | «cap» | «fund»}, of the prizes a try of this `source` would have
        a chance of."""
        found: dict[str, str] = {}
        for why, prizes in (("archive", self.archive), ("cap", self.cap), ("fund", self.big)):
            for prize in prizes:
                if weight_of(prize, source):
                    found.setdefault(str(prize.id), why)
        return found


async def shut_now(
    uow: Uow,
    prizes: Sequence[ReelPrize],
    gone: list[ReelPrize],
    user_id: int,
    source: str,
    now: datetime,
    tz: tzinfo,
) -> Shut:
    """Read under the spin's locks, so two spins never both count on the same room. `gone`: the
    prizes the archive cannot pay (the caller knows them)."""
    capped = await limits.closed(uow, prizes, user_id, source, now, tz)
    big = await fund.big_for(uow, prizes, source)
    return Shut(gone, capped, fund.closed(big, prizes, source), big)
