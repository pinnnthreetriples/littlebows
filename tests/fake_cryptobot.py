"""Crypto Pay as a provider the tests can steer: invoice creation and per-invoice status."""

import json
from dataclasses import dataclass, field
from itertools import count

import httpx
import respx

CB_API = "https://cb.test/api"
CB_TOKEN = "cb-token"  # noqa: S105 - fake test token


@dataclass
class FakeCryptoBot:
    """`status` answers for every invoice; `by_id` overrides it (a status or a whole response)."""

    created: respx.Route
    polled: respx.Route
    status: str = "active"
    by_id: dict[int, str | httpx.Response] = field(default_factory=dict)


def invoices(*items: tuple[int, str]) -> dict:
    return {"ok": True, "result": {"items": [{"invoice_id": n, "status": s} for n, s in items]}}


def mock_cryptobot(first_id: int = 77) -> FakeCryptoBot:
    ids = count(first_id)

    def create(_request: httpx.Request) -> httpx.Response:
        n = next(ids)
        url = f"https://t.me/CryptoBot?start=IV{n}"
        return httpx.Response(
            200, json={"ok": True, "result": {"invoice_id": n, "bot_invoice_url": url}}
        )

    def poll(request: httpx.Request) -> httpx.Response:
        wanted = int(json.loads(request.content)["invoice_ids"])
        answer = fake.by_id.get(wanted, fake.status)
        if isinstance(answer, httpx.Response):
            return answer
        return httpx.Response(200, json=invoices((wanted, answer)))

    fake = FakeCryptoBot(
        respx.post(f"{CB_API}/createInvoice").mock(side_effect=create),
        respx.post(f"{CB_API}/getInvoices").mock(side_effect=poll),
    )
    return fake
