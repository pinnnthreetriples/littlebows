"""OrbChain REST client, adapted from noxX Shop: hosted invoice plus status polling."""

import logging
import math
from dataclasses import dataclass, field
from typing import Any

import httpx

from shop_bot.payments.errors import BadReply, PaymentError

logger = logging.getLogger(__name__)


class OrbChainError(PaymentError):
    pass


@dataclass(frozen=True)
class OrbChain:
    api_base: str
    api_key: str = field(repr=False)
    timeout: float = 20.0

    def _url(self, path: str) -> str:
        return f"{self.api_base.rstrip('/')}{path}"

    async def create_invoice(
        self, amount_usd: float, order_id: str, description: str, lifetime_minutes: int
    ) -> dict[str, Any]:
        payload = {
            "amount": f"{round(amount_usd, 2):.2f}",
            "currency": "USD",
            "order_id": order_id,
            "description": description,
            "lifetime": lifetime_minutes,
        }
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                resp = await client.post(
                    self._url("/v1/payment/invoice"),
                    json=payload,
                    headers={"merchant_api_key": self.api_key},
                )
        except httpx.HTTPError as error:
            raise OrbChainError(f"OrbChain unreachable: {type(error).__name__}") from error
        if resp.status_code != 200:
            logger.warning("OrbChain invoice failed %s: %s", resp.status_code, resp.text[:300])
            raise OrbChainError(f"OrbChain invoice failed: HTTP {resp.status_code}")
        data = _data(resp)
        if not data.get("payment_url") or not data.get("track_id"):
            raise OrbChainError("OrbChain invoice response missing payment_url")
        return data

    async def get_payment(self, track_id: str) -> dict[str, Any]:
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                resp = await client.get(
                    self._url(f"/v1/payment/{track_id}"), headers={"merchant_api_key": self.api_key}
                )
        except httpx.HTTPError as error:
            raise OrbChainError(f"OrbChain unreachable: {type(error).__name__}") from error
        if resp.status_code != 200:
            raise OrbChainError(f"OrbChain status failed: HTTP {resp.status_code}")
        return _data(resp)


def _data(resp: httpx.Response) -> dict[str, Any]:
    """The «data» object of an answer; anything else (HTML, a list) is a provider error."""
    try:
        body = resp.json()
    except ValueError as error:
        raise BadReply("OrbChain answered with something that is not JSON") from error
    data = body.get("data") if isinstance(body, dict) else None
    if data is not None and not isinstance(data, dict):
        raise BadReply("OrbChain answer has an unexpected shape")
    return data or {}


def is_paid(payload: dict[str, Any]) -> bool:
    return str(payload.get("status") or "").lower() == "paid"


def credited_usd(payload: dict[str, Any]) -> float | None:
    """USD actually credited; None when the payload says nothing about amounts.

    Zero means "nothing landed" and must block fulfilment, so it is never folded into None.
    """
    txs = payload.get("transactions")
    if isinstance(txs, list) and txs:
        if not all(isinstance(t, dict) for t in txs):
            raise BadReply("OrbChain transactions have an unexpected shape")
        credited = [t for t in txs if str(t.get("status", "")).upper() == "CREDITED"]
        return sum(_usd(t.get("amount_usd") or 0) for t in credited)
    if payload.get("amount_usd") is None:
        return None
    return _usd(payload["amount_usd"])


def _usd(raw: Any) -> float:
    try:
        value = float(raw)
    except (TypeError, ValueError) as error:
        raise BadReply(f"OrbChain amount is not a number: {raw!r}") from error
    if not math.isfinite(value) or value < 0:
        raise BadReply(f"OrbChain amount is not a valid sum: {raw!r}")
    return value
