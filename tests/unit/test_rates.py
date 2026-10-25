import httpx
import pytest

from shop_bot.payments import rates
from shop_bot.payments.rates import RateCache


class _FailingClient:
    calls = 0

    def __init__(self, **_kwargs: object) -> None:
        pass

    async def __aenter__(self) -> "_FailingClient":
        return self

    async def __aexit__(self, *_args: object) -> None:
        return None

    async def get(self, url: str) -> httpx.Response:
        _FailingClient.calls += 1
        raise httpx.ConnectTimeout("timeout", request=httpx.Request("GET", url))


class _RateClient(_FailingClient):
    async def get(self, url: str) -> httpx.Response:
        return httpx.Response(200, json={"Valute": {"USD": {"Value": 92.5}}})


async def test_failed_rate_is_not_retried_on_every_screen(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(rates.httpx, "AsyncClient", _FailingClient)
    cache = RateCache()
    assert await cache.cbr_usd() is None
    assert cache.task is not None
    await cache.task
    assert await cache.cbr_usd() is None
    assert _FailingClient.calls == 1


async def test_rate_arrives_in_background(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(rates.httpx, "AsyncClient", _RateClient)
    cache = RateCache()
    assert await cache.cbr_usd() is None
    assert cache.task is not None
    await cache.task
    assert await cache.cbr_usd() == 92.5
