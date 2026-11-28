"""The Heleket client against the ASSUMED shapes of its API (see its module docstring: not yet
checked against the official docs), and the provider registry that picks Heleket or CryptoBot."""

import base64
import hashlib
import json
from datetime import timedelta

import httpx
import pytest
import respx

from shop_bot.config import Settings
from shop_bot.payments.cryptobot.provider import CryptoBotProvider
from shop_bot.payments.errors import BadReply, PaymentError
from shop_bot.payments.heleket.client import Heleket, sign
from shop_bot.services.checkout import provider
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN, FakeCryptoBot
from tests.handlers.harness import TEST_TOKEN

BASE = "https://heleket.test"
client = Heleket("merchant-uuid", "secret-key", BASE)


def answer(result: object, state: int = 0) -> httpx.Response:
    return httpx.Response(200, json={"state": state, "result": result})


@respx.mock
async def test_create_sends_a_signed_usd_invoice() -> None:
    route = respx.post(f"{BASE}/v1/payment").mock(
        return_value=answer(
            {"uuid": "abc", "url": "https://pay.heleket.test/abc", "expired_at": 1800000000}
        )
    )
    invoice = await client.create_invoice("inv-7", 1250, "Videos", timedelta(minutes=60))
    assert (invoice.external_id, invoice.pay_url) == ("hk:abc", "https://pay.heleket.test/abc")
    assert invoice.expires_at is not None and invoice.expires_at.year == 2027
    request = route.calls.last.request
    assert json.loads(request.content) == {
        "amount": "12.50",
        "currency": "USD",
        "order_id": "inv-7",
        "lifetime": 3600,
    }
    assert request.headers["merchant"] == "merchant-uuid"
    expected = hashlib.md5(base64.b64encode(request.content) + b"secret-key").hexdigest()  # noqa: S324 - the provider's scheme
    assert request.headers["sign"] == expected == sign(request.content, "secret-key")


@respx.mock
async def test_the_lifetime_is_kept_inside_the_assumed_range() -> None:
    route = respx.post(f"{BASE}/v1/payment").mock(
        return_value=answer({"uuid": "abc", "url": "https://p.test/abc"})
    )
    await client.create_invoice("inv-1", 100, "x", timedelta(minutes=1))
    await client.create_invoice("inv-2", 100, "x", timedelta(days=3))
    lifetimes = [json.loads(call.request.content)["lifetime"] for call in route.calls]
    assert lifetimes == [300, 43200]


@pytest.mark.parametrize(
    ("heleket_status", "ours"),
    [
        ("check", "pending"),
        ("process", "pending"),
        ("confirm_check", "pending"),
        ("wrong_amount", "pending"),
        ("paid", "paid"),
        ("paid_over", "paid"),
        ("cancel", "expired"),
        ("fail", "failed"),
        ("system_fail", "failed"),
    ],
)
@respx.mock
async def test_statuses_map_to_ours(heleket_status: str, ours: str) -> None:
    route = respx.post(f"{BASE}/v1/payment/info").mock(
        return_value=answer({"uuid": "abc", "payment_status": heleket_status})
    )
    assert await client.get_status("hk:abc") == ours
    assert json.loads(route.calls.last.request.content) == {"uuid": "abc"}


@respx.mock
async def test_bad_answers_are_errors_not_payments() -> None:
    respx.post(f"{BASE}/v1/payment").mock(return_value=answer({"uuid": "abc"}))
    with pytest.raises(BadReply):
        await client.create_invoice("inv-1", 100, "x", timedelta(minutes=60))
    respx.post(f"{BASE}/v1/payment/info").mock(return_value=answer({}))
    with pytest.raises(BadReply):
        await client.get_status("hk:abc")


@respx.mock
async def test_a_refusal_or_an_outage_is_a_payment_error() -> None:
    respx.post(f"{BASE}/v1/payment").mock(return_value=answer({}, state=1))
    with pytest.raises(PaymentError):
        await client.create_invoice("inv-1", 100, "x", timedelta(minutes=60))
    respx.post(f"{BASE}/v1/payment/info").mock(side_effect=httpx.ConnectError("down"))
    with pytest.raises(PaymentError):
        await client.get_status("hk:abc")
    respx.post(f"{BASE}/v1/payment/info").mock(return_value=httpx.Response(502, text="bad gateway"))
    with pytest.raises(PaymentError):
        await client.get_status("hk:abc")


async def test_it_cannot_close_an_invoice() -> None:
    assert client.can_cancel is False
    with pytest.raises(PaymentError):
        await client.cancel("hk:abc")


def test_the_registry_builds_heleket_only_with_both_keys() -> None:
    bare = Settings(bot_token=TEST_TOKEN)
    assert provider(bare, "heleket") is None
    assert provider(Settings(bot_token=TEST_TOKEN, heleket_merchant_id="m"), "heleket") is None
    both = Settings(
        bot_token=TEST_TOKEN, heleket_merchant_id="m", heleket_api_key="k", heleket_api_base=BASE
    )
    built = provider(both, "heleket")
    assert isinstance(built, Heleket) and built.api_base == BASE
    assert provider(both, "stars") is None and provider(both, "cryptobot") is None
    blank = Settings(bot_token=TEST_TOKEN, heleket_merchant_id="", heleket_api_key="")
    assert provider(blank, "heleket") is None


@respx.mock
async def test_the_cryptobot_adapter_keeps_its_wire_format() -> None:
    fake = FakeCryptoBot()
    config = Settings(bot_token=TEST_TOKEN, cryptobot_token=CB_TOKEN, cryptobot_api_base=CB_API)
    adapter = provider(config, "cryptobot")
    assert isinstance(adapter, CryptoBotProvider) and adapter.can_cancel
    opened = await adapter.create_invoice("inv-5", 250, "Videos", timedelta(minutes=60))
    assert (opened.external_id, opened.pay_url) == ("cb:1", "https://t.me/CryptoBot?start=IV1")
    sent = json.loads(fake.create.calls.last.request.content)
    assert (sent["amount"], sent["payload"], sent["expires_in"]) == ("2.50", "inv-5", 3600)
    assert await adapter.get_status("cb:1") == "pending"
    fake.statuses["1"] = "paid"
    assert await adapter.get_status("cb:1") == "paid"
    fake.statuses["1"] = "expired"
    assert await adapter.get_status("cb:1") == "expired"
    fake.statuses["1"] = "active"
    await adapter.cancel("cb:1")
    assert await adapter.get_status("cb:1") == "unknown"
