"""Heleket (crypto payments) behind the `CryptoProvider` interface: a SKELETON built from what is
publicly known about the API, NOT from the official documentation.

!!! Every field name, header, endpoint and status below must be verified against the official
Heleket docs before the owner sets HELEKET_MERCHANT_ID / HELEKET_API_KEY: until both are set
the shop never builds this client (services/checkout.provider), so nothing here runs in
production. The assumptions, in one place so they can be checked one by one:

- base URL `https://api.heleket.com`, JSON over HTTPS, every call is a POST;
- headers `merchant: <merchant uuid>` and `sign: md5(base64(<json body>) + <api key>)` (hex),
  computed over the exact bytes sent (the compact JSON written by `_body`);
- create: `POST /v1/payment` with `amount` (a string, "12.50"), `currency` ("USD"), `order_id`,
  `lifetime` (seconds); answer `{"state": 0, "result": {"uuid", "url", "expired_at" (unix time),
  "payment_status", ...}}`; `state` is 0 on success;
- status: `POST /v1/payment/info` with `{"uuid": ...}`; answer `result.payment_status`;
- statuses: `check`, `process`, `confirm_check` (waiting), `paid`, `paid_over` (paid, more than
  asked), `cancel` (the invoice's life ended unpaid), `fail`, `system_fail`, `wrong_amount`
  (see `_STATUS`);
- no way to close an unpaid invoice: `can_cancel` is False and it simply ends by its lifetime.
"""

import base64
import hashlib
import json
import logging
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx

from shop_bot.payments.errors import BadReply, PaymentError
from shop_bot.payments.provider import ProviderInvoice, Status

logger = logging.getLogger(__name__)

PREFIX = "hk:"
API_BASE = "https://api.heleket.com"
CENTS = 100
MIN_LIFETIME, MAX_LIFETIME = 300, 43200  # seconds: the range the API is assumed to accept
# payment_status -> ours. `wrong_amount` stays "pending": money may have arrived but not the
# whole price, so the invoice is not closed under the buyer; an admin settles it by hand.
_STATUS: dict[str, Status] = {
    "paid": "paid",
    "paid_over": "paid",
    "cancel": "expired",
    "fail": "failed",
    "system_fail": "failed",
}


class HeleketError(PaymentError):
    pass


def _body(payload: dict[str, Any]) -> bytes:
    return json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode()


def sign(body: bytes, api_key: str) -> str:
    return hashlib.md5(base64.b64encode(body) + api_key.encode()).hexdigest()  # noqa: S324 - the provider's scheme


@dataclass(frozen=True)
class Heleket:
    merchant_id: str
    api_key: str = field(repr=False)
    api_base: str = API_BASE
    timeout: float = 20.0
    can_cancel: bool = False

    async def _call(self, path: str, payload: dict[str, Any]) -> dict[str, Any]:
        body = _body(payload)
        headers = {
            "merchant": self.merchant_id,
            "sign": sign(body, self.api_key),
            "Content-Type": "application/json",
        }
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                resp = await client.post(
                    f"{self.api_base.rstrip('/')}{path}", content=body, headers=headers
                )
            answer = resp.json()
        except (httpx.HTTPError, ValueError) as error:
            raise HeleketError(f"Heleket unreachable: {type(error).__name__}") from error
        if not isinstance(answer, dict) or answer.get("state") != 0 or resp.status_code >= 400:
            logger.warning("Heleket %s failed %s: %s", path, resp.status_code, resp.text[:300])
            raise HeleketError(f"Heleket {path} failed: HTTP {resp.status_code}")
        result = answer.get("result")
        if not isinstance(result, dict):
            raise BadReply("Heleket answer has no result")
        return result

    async def create_invoice(
        self, order_ref: str, amount_usd_cents: int, description: str, lifetime: timedelta
    ) -> ProviderInvoice:
        # `description` has no field in the assumed API: the invoice is told apart by order_id.
        seconds = min(max(int(lifetime.total_seconds()), MIN_LIFETIME), MAX_LIFETIME)
        result = await self._call(
            "/v1/payment",
            {
                "amount": f"{amount_usd_cents / CENTS:.2f}",
                "currency": "USD",
                "order_id": order_ref,
                "lifetime": seconds,
            },
        )
        uuid, url = result.get("uuid"), result.get("url")
        if not uuid or not url:
            raise BadReply("Heleket invoice answer misses uuid or url")
        ends = result.get("expired_at")
        expires = datetime.fromtimestamp(ends, UTC) if isinstance(ends, int) else None
        return ProviderInvoice(f"{PREFIX}{uuid}", str(url), expires)

    async def get_status(self, external_id: str) -> Status:
        result = await self._call("/v1/payment/info", {"uuid": external_id.removeprefix(PREFIX)})
        status = result.get("payment_status")
        if not isinstance(status, str):
            raise BadReply("Heleket info answer has no payment_status")
        if status == "wrong_amount":
            logger.warning("Heleket invoice %s was paid with a wrong amount", external_id)
        return _STATUS.get(status, "pending")

    async def cancel(self, external_id: str) -> None:
        raise HeleketError("Heleket invoices cannot be closed, they end by their lifetime")
