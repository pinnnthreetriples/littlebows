"""The Crypto Pay (@CryptoBot) client behind the `CryptoProvider` interface."""

from dataclasses import dataclass
from datetime import timedelta

from shop_bot.payments.cryptobot.client import CryptoBot, is_expired, is_paid
from shop_bot.payments.provider import ProviderInvoice, Status

PREFIX = "cb:"
CENTS = 100


@dataclass(frozen=True)
class CryptoBotProvider:
    client: CryptoBot
    can_cancel: bool = True

    async def create_invoice(
        self, order_ref: str, amount_usd_cents: int, description: str, lifetime: timedelta
    ) -> ProviderInvoice:
        data = await self.client.create_invoice(
            amount_usd_cents / CENTS, order_ref, description, int(lifetime.total_seconds()) // 60
        )
        return ProviderInvoice(f"{PREFIX}{data['invoice_id']}", data["bot_invoice_url"])

    async def get_status(self, external_id: str) -> Status:
        data = await self.client.get_invoice(external_id.removeprefix(PREFIX))
        if is_paid(data):
            return "paid"
        if not data:
            return "unknown"
        return "expired" if is_expired(data) else "pending"

    async def cancel(self, external_id: str) -> None:
        await self.client.delete_invoice(external_id.removeprefix(PREFIX))
