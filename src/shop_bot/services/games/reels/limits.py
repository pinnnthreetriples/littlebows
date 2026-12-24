"""The caps on what free and won tries of «Барабаны» give one player, apart from the wheel's.

Only the game's own spins with such tries count, and only they are limited: a bought try has no
caps. Stars and videos are counted over the last 7 days, tries from 00:00 shop time. A prize
that would take the player over a cap is not drawn (draw.py gives its chance to the empty one).
Times: `now` is naive shop time in `tz`, `reel_spins.created_at` is UTC."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta, tzinfo

from shop_bot.db.models.reels import ReelPrize
from shop_bot.repos.uow import Uow

FREE_SOURCES = ("free", "bonus")
WEEK = timedelta(days=7)
KEYS = {
    "week_stars": "reels_week_stars_cap",
    "week_videos": "reels_week_video_cap",
    "day_tries": "reels_day_tries_cap",
}


@dataclass(frozen=True)
class Caps:
    """The owner's limits; 0 is no limit."""

    week_stars: int = 0
    week_videos: int = 0
    day_tries: int = 0


@dataclass(frozen=True)
class Won:
    """What the player's free and won tries gave so far."""

    week_stars: int = 0
    week_videos: int = 0
    day_tries: int = 0


def over(kind: str, amount: int, caps: Caps, won: Won) -> bool:
    """Whether a prize of `amount` of this `kind` would take the player over its cap."""
    cap, had = {
        "stars": (caps.week_stars, won.week_stars),
        "videos": (caps.week_videos, won.week_videos),
        "tries": (caps.day_tries, won.day_tries),
    }.get(kind, (0, 0))
    return cap > 0 and had + amount > cap


async def caps_now(uow: Uow) -> Caps:
    return Caps(**{name: max(await uow.settings.get_int(key), 0) for name, key in KEYS.items()})


async def closed(
    uow: Uow,
    prizes: Sequence[ReelPrize],
    user_id: int,
    source: str,
    now: datetime,
    tz: tzinfo,
) -> list[ReelPrize]:
    """The prizes a try of this `source` cannot draw for the caps."""
    if source not in FREE_SOURCES:
        return []
    caps = await caps_now(uow)
    midnight = datetime.combine(now.date(), datetime.min.time())
    week_from, day_from = (
        local.replace(tzinfo=tz).astimezone(UTC).replace(tzinfo=None)
        for local in (now - WEEK, midnight)
    )
    won = Won(*await uow.reels.spins.won(user_id, FREE_SOURCES, week_from, day_from))
    return [prize for prize in prizes if over(prize.kind, prize.amount, caps, won)]
