"""The prizes a spin of «Барабаны» cannot draw now, and why (kept on the spin for the statistics)."""

from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime, tzinfo

from shop_bot.db.models.reels import ReelPrize
from shop_bot.repos.uow import Uow
from shop_bot.services import game_discount, personal_discount
from shop_bot.services.errors import Notice
from shop_bot.services.games.chest_rest import COUNT
from shop_bot.services.games.reels import fund, limits
from shop_bot.services.games.reels.draw import weight_of
from shop_bot.services.video_starter import selection

COUPON_MIN = 20  # an active personal discount of at least this percent blocks another coupon


@dataclass(frozen=True)
class Shut:
    """`archive`: the archive cannot pay the videos (or nobody gives the prize); `cap`: over a cap
    of free and won tries; `big`: a big one the fund cannot pay; `coupon`: the player already has
    an active coupon or newbie discount >= 20%. `rules`: which prizes are big."""

    archive: list[ReelPrize]
    cap: list[ReelPrize]
    big: list[ReelPrize]
    rules: fund.BigPrizes
    coupon: list[ReelPrize] = field(default_factory=list)

    @property
    def held(self) -> list[ReelPrize]:
        """What this player may not get with this try, though the shop could give it."""
        return self.cap + self.big + self.coupon

    def reasons(self, source: str) -> dict[str, str]:
        """{prize id: «archive» | «cap» | «fund» | «coupon»}, of the prizes a try of this `source`
        would have a chance of."""
        found: dict[str, str] = {}
        groups = (
            ("archive", self.archive),
            ("cap", self.cap),
            ("fund", self.big),
            ("coupon", self.coupon),
        )
        for why, prizes in groups:
            for prize in prizes:
                if weight_of(prize, source):
                    found.setdefault(str(prize.id), why)
        return found


async def _has_coupon(uow: Uow, user_id: int, utc: datetime) -> bool:
    """Whether the player already has any active won coupon or a newbie discount >= COUPON_MIN%."""
    if await game_discount.won(uow, user_id, utc) is not None:
        return True
    newbie = await personal_discount.active(uow, user_id, utc)
    return newbie is not None and newbie.percent >= COUPON_MIN


async def _can_make_chests(uow: Uow, user_id: int) -> bool:
    """Whether `sale.start` can pick COUNT videos from one pool (otherwise `_discount` falls back
    to `_coupon`)."""
    try:
        _links, starters = await selection(uow, user_id, COUNT)
    except Notice:
        return False
    return not (0 < starters < COUNT)


async def coupon_closed_now(
    uow: Uow,
    prizes: Sequence[ReelPrize],
    user_id: int,
    utc: datetime,
    *,
    extra_coupon: bool = False,
) -> list[ReelPrize]:
    """Prizes closed by the repeat-coupon rule at `utc` (coupon, and discount when 3 chests from
    one pool cannot be built)."""
    if not any(prize.kind in ("coupon", "discount") for prize in prizes):
        return []
    if not extra_coupon and not await _has_coupon(uow, user_id, utc):
        return []
    blocked = {"coupon"}
    if any(prize.kind == "discount" for prize in prizes) and not await _can_make_chests(
        uow, user_id
    ):
        blocked.add("discount")
    return [prize for prize in prizes if prize.kind in blocked]


_coupon_closed = coupon_closed_now


async def shut_now(
    uow: Uow,
    prizes: Sequence[ReelPrize],
    gone: list[ReelPrize],
    user_id: int,
    source: str,
    now: datetime,
    tz: tzinfo,
    *,
    extra_coupon: bool = False,
) -> Shut:
    """Read under the spin's locks, so two spins never both count on the same room. `gone`: the
    prizes the archive cannot pay (the caller knows them). `extra_coupon`: a coupon >= COUPON_MIN%
    being granted on this very spin (e.g. Day-4 daily streak gift)."""
    utc = now.replace(tzinfo=tz).astimezone(UTC).replace(tzinfo=None)
    capped = await limits.closed(uow, prizes, user_id, source, now, tz)
    big = await fund.big_for(uow, prizes, source)
    coupon = await _coupon_closed(uow, prizes, user_id, utc, extra_coupon=extra_coupon)
    return Shut(gone, capped, fund.closed(big, prizes, source), big, coupon)
