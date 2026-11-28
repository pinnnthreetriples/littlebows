"""What the shop needs from a crypto payment provider, so CryptoBot (Telegram) and Heleket
(Discord) are interchangeable behind `services/checkout.provider`.

An `external_id` is the id stored in `invoices.external_id`, WITH the provider's prefix
("cb:" for CryptoBot, "hk:" for Heleket): the provider strips its own prefix when it talks to
its API, so callers never look inside it."""

from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Literal, Protocol

# "unknown" is the provider answering that it has no such invoice (CryptoBot answers with an
# empty list for a deleted one); the others are the invoice's states, whatever the provider
# calls them.
Status = Literal["pending", "paid", "expired", "failed", "unknown"]


@dataclass(frozen=True)
class ProviderInvoice:
    external_id: str  # prefixed, see the module docstring
    pay_url: str
    expires_at: datetime | None = None  # the provider's own end of life, when it tells


class CryptoProvider(Protocol):
    @property
    def can_cancel(self) -> bool:
        """False: an unpaid invoice cannot be closed at the provider, it just ends."""

    async def create_invoice(
        self, order_ref: str, amount_usd_cents: int, description: str, lifetime: timedelta
    ) -> ProviderInvoice:
        """A USD-priced invoice; raises PaymentError when the provider refuses or is down."""

    async def get_status(self, external_id: str) -> Status:
        """Raises PaymentError when the provider is down, BadReply on an answer of a wrong shape."""

    async def cancel(self, external_id: str) -> None:
        """Closes an unpaid invoice; raises PaymentError when the provider refuses (it may have
        been paid this very moment)."""
