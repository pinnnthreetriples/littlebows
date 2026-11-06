"""How long an invoice lives: fixed on the row when it is issued, the same for every method."""

from datetime import UTC, datetime, timedelta
from math import ceil

from shop_bot.db.models.invoices import Invoice


def utc_now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)  # created_at and expires_at are stored in UTC


def expiry(minutes: int) -> datetime:
    """The expires_at of an invoice issued now."""
    return utc_now() + timedelta(minutes=minutes)


def deadline(invoice: Invoice, minutes: int) -> datetime:
    """The invoice's own end; a row without one (made before it was stored) uses `minutes`."""
    if invoice.expires_at is not None:
        return invoice.expires_at
    return invoice.created_at + timedelta(minutes=minutes)


def time_left(invoice: Invoice, minutes: int) -> timedelta:
    return deadline(invoice, minutes) - utc_now()


def minutes_left(invoice: Invoice, minutes: int) -> int:
    """Whole minutes the invoice stays valid, at least one."""
    return max(1, ceil(time_left(invoice, minutes).total_seconds() / 60))
