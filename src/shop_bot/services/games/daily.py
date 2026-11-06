"""The shop's day for the free try: it starts at 00:00 in the shop's time zone (Europe/Moscow by
default, `Settings.timezone`). Times here are naive datetimes in that zone, like `Ctx.now()`."""

from datetime import datetime, timedelta

from shop_bot.config import Settings


def local_now(config: Settings) -> datetime:
    return datetime.now(config.tz).replace(tzinfo=None)


def day_of(now: datetime) -> str:
    """The day a free try belongs to, as stored in `game_plays.day`."""
    return now.date().isoformat()


def resets_in(now: datetime) -> int:
    """Seconds until the next free try (the next 00:00), at least 1."""
    midnight = datetime.combine(now.date() + timedelta(days=1), datetime.min.time())
    return max(1, int((midnight - now).total_seconds()))
