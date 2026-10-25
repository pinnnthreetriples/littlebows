"""Crypto Pay API (@CryptoBot) client: a fiat-priced invoice plus status polling."""

import logging
from dataclasses import dataclass, field
from typing import Any

import httpx

from shop_bot.payments.errors import BadReply, PaymentError

logger = logging.getLogger(__name__)


class CryptoBotError(PaymentError):
    pass


@dataclass(frozen=True)
class CryptoBot:
    api_base: str
    token: str = field(repr=False)
    timeout: float = 20.0

    async def _call(self, method: str, payload: dict[str, Any]) -> Any:
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                resp = await client.post(
                    f"{self.api_base.rstrip('/')}/{method}",
                    json=payload,
                    headers={"Crypto-Pay-API-Token": self.token},
                )
            body = resp.json()
        except (httpx.HTTPError, ValueError) as error:
            raise CryptoBotError(f"CryptoBot unreachable: {type(error).__name__}") from error
        if not isinstance(body, dict) or not body.get("ok"):
            logger.warning("CryptoBot %s failed %s: %s", method, resp.status_code, resp.text[:300])
            raise CryptoBotError(f"CryptoBot {method} failed: HTTP {resp.status_code}")
        return body.get("result")

    async def create_invoice(
        self, amount_usd: float, payload: str, description: str, lifetime_minutes: int
    ) -> dict[str, Any]:
        # A USD-priced invoice: the buyer picks any coin and pays exactly this many dollars.
        result = await self._call(
            "createInvoice",
            {
                "currency_type": "fiat",
                "fiat": "USD",
                "amount": f"{round(amount_usd, 2):.2f}",
                "description": description,
                "payload": payload,
                "expires_in": lifetime_minutes * 60,
            },
        )
        if not isinstance(result, dict) or not result.get("invoice_id"):
            raise CryptoBotError("CryptoBot invoice response missing invoice_id")
        if not result.get("bot_invoice_url"):
            raise CryptoBotError("CryptoBot invoice response missing bot_invoice_url")
        return result

    async def get_invoice(self, invoice_id: str) -> dict[str, Any]:
        result = await self._call("getInvoices", {"invoice_ids": invoice_id})
        items = (result.get("items") if isinstance(result, dict) else result) or []
        if not isinstance(items, list) or not all(isinstance(item, dict) for item in items):
            raise BadReply("CryptoBot getInvoices answer has an unexpected shape")
        for item in items:
            if str(item.get("invoice_id")) == invoice_id:
                return item
        return {}

    async def delete_invoice(self, invoice_id: str) -> None:
        """Closes an unpaid invoice at the provider; raises CryptoBotError when it refuses."""
        result = await self._call("deleteInvoice", {"invoice_id": int(invoice_id)})
        if result is not True:
            raise CryptoBotError("CryptoBot deleteInvoice did not confirm")


def is_paid(invoice: dict[str, Any]) -> bool:
    return invoice.get("status") == "paid"


def is_expired(invoice: dict[str, Any]) -> bool:
    return invoice.get("status") == "expired"
