"""How long an invoice lives: fixed on the row when it is issued, the same for every method."""

from datetime import UTC, datetime, timedelta
from math import ceil

from shop_bot.db.models.shop import TopUp


def utc_now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)  # created_at and expires_at are stored in UTC


def expiry(minutes: int) -> datetime:
    """The expires_at of an invoice issued now."""
    return utc_now() + timedelta(minutes=minutes)


def deadline(topup: TopUp, minutes: int) -> datetime:
    """The invoice's own end; a row without one (made before it was stored) uses `minutes`."""
    if topup.expires_at is not None:
        return topup.expires_at
    return topup.created_at + timedelta(minutes=minutes)


def time_left(topup: TopUp, minutes: int) -> timedelta:
    return deadline(topup, minutes) - utc_now()


def minutes_left(topup: TopUp, minutes: int) -> int:
    """Whole minutes the invoice stays valid, at least one."""
    return max(1, ceil(time_left(topup, minutes).total_seconds() / 60))
