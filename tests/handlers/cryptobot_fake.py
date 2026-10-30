"""A stand-in for the Crypto Pay API: invoices are created with ids 1, 2, ... and polled by id."""

import json
from itertools import count

import httpx
import respx

CB_API = "https://cb.test/api"
CB_TOKEN = "cb-token"  # noqa: S105 - fake test token


class FakeCryptoBot:
    """Call inside a @respx.mock test. `status` is what every known invoice reports; set
    `statuses[invoice_id]` to override one, `broken` to make getInvoices answer garbage."""

    def __init__(self, status: str = "active") -> None:
        self.status = status
        self.statuses: dict[str, str] = {}
        self.broken: dict[str, httpx.Response | Exception] = {}
        self.created: list[str] = []
        self._ids = count(1)
        self.create = respx.post(f"{CB_API}/createInvoice").mock(side_effect=self._create)
        self.poll = respx.post(f"{CB_API}/getInvoices").mock(side_effect=self._poll)

    def _create(self, _request: httpx.Request) -> httpx.Response:
        invoice_id = str(next(self._ids))
        self.created.append(invoice_id)
        url = f"https://t.me/CryptoBot?start=IV{invoice_id}"
        result = {"invoice_id": int(invoice_id), "bot_invoice_url": url}
        return httpx.Response(200, json={"ok": True, "result": result})

    def _poll(self, request: httpx.Request) -> httpx.Response:
        invoice_id = str(json.loads(request.content)["invoice_ids"])
        if invoice_id in self.broken:
            answer = self.broken[invoice_id]
            if isinstance(answer, Exception):
                raise answer
            return answer
        status = self.statuses.get(invoice_id, self.status)
        items = [{"invoice_id": int(invoice_id), "status": status}]
        return httpx.Response(200, json={"ok": True, "result": {"items": items}})
