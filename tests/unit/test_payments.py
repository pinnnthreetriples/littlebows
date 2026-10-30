import json

import httpx
import pytest
import respx

from shop_bot.config import Settings
from shop_bot.db.models.shop import TopUp, User
from shop_bot.payments.credit import credit
from shop_bot.payments.cryptobot.client import CryptoBot, CryptoBotError, is_expired, is_paid
from shop_bot.payments.errors import BadReply, PaymentError
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.topup import new_topup
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN
from tests.handlers.harness import TEST_TOKEN


async def _topup(uow: Uow, referrer: int | None = None) -> TopUp:
    if referrer is not None:
        uow.add(User(id=referrer))
        await uow.flush()
    uow.add(User(id=77, referrer_id=referrer))
    await uow.flush()
    return await uow.topups.add(
        TopUp(user_id=77, method="cryptobot", external_id="cb:1", amount_cents=6000)
    )


async def _balance(uow: Uow, user_id: int) -> int:
    user = await uow.users.get(user_id)
    assert user is not None
    await uow.refresh(user)
    return user.balance_cents


async def test_credit_is_idempotent(uow: Uow) -> None:
    topup = await _topup(uow)
    assert (await credit(uow, topup)).result == "paid"
    assert (await credit(uow, topup)).result == "duplicate"
    assert await _balance(uow, 77) == 6000


async def test_underpayment_is_not_accepted(uow: Uow) -> None:
    topup = await _topup(uow)
    assert (await credit(uow, topup, credited_usd=50.0)).result == "underpaid"
    assert await _balance(uow, 77) == 0


async def test_topup_pays_the_referrer_nothing(uow: Uow) -> None:
    topup = await _topup(uow, referrer=5)
    assert (await credit(uow, topup)).result == "paid"
    assert await _balance(uow, 5) == 0


def test_provider_statuses() -> None:
    assert is_paid({"status": "paid"}) and not is_paid({"status": "active"}) and not is_paid({})
    assert is_expired({"status": "expired"}) and not is_expired({"status": "paid"})


@respx.mock
async def test_cryptobot_invoice_and_status() -> None:
    created = respx.post(f"{CB_API}/createInvoice").respond(
        json={"ok": True, "result": {"invoice_id": 7, "bot_invoice_url": "https://pay/7"}}
    )
    respx.post(f"{CB_API}/getInvoices").respond(
        json={"ok": True, "result": {"items": [{"invoice_id": 7, "status": "paid"}]}}
    )
    client = CryptoBot(CB_API, CB_TOKEN)
    invoice = await client.create_invoice(12.345, "topup-1", "Пополнение", 15)
    sent = created.calls[0].request
    assert sent.headers["Crypto-Pay-API-Token"] == CB_TOKEN
    body = json.loads(sent.content)
    assert body == {
        "currency_type": "fiat",
        "fiat": "USD",
        "amount": "12.35",
        "description": "Пополнение",
        "payload": "topup-1",
        "expires_in": 900,
    }
    assert invoice["bot_invoice_url"] == "https://pay/7"
    assert is_paid(await client.get_invoice("7"))
    assert await client.get_invoice("8") == {}  # an unknown invoice is no invoice, not an error


@respx.mock
async def test_cryptobot_delete_invoice_needs_the_providers_confirmation() -> None:
    route = respx.post(f"{CB_API}/deleteInvoice")
    route.respond(json={"ok": True, "result": True})
    client = CryptoBot(CB_API, CB_TOKEN)
    await client.delete_invoice("7")
    assert json.loads(route.calls[0].request.content) == {"invoice_id": 7}
    route.respond(json={"ok": True, "result": False})
    with pytest.raises(CryptoBotError):
        await client.delete_invoice("7")


@respx.mock
async def test_cryptobot_errors_are_wrapped() -> None:
    respx.post(f"{CB_API}/createInvoice").respond(status_code=500)
    respx.post(f"{CB_API}/getInvoices").mock(side_effect=httpx.ConnectError("down"))
    respx.post(f"{CB_API}/deleteInvoice").respond(
        status_code=400, json={"ok": False, "error": {"code": 400, "name": "INVOICE_NOT_FOUND"}}
    )
    client = CryptoBot(CB_API, CB_TOKEN)
    with pytest.raises(CryptoBotError):
        await client.create_invoice(1, "o", "d", 15)
    with pytest.raises(CryptoBotError):
        await client.get_invoice("x")
    with pytest.raises(CryptoBotError):
        await client.delete_invoice("1")


@respx.mock
async def test_malformed_invoice_answer_fails_the_topup(uow: Uow) -> None:
    uow.add(User(id=77))
    await uow.flush()
    respx.post(f"{CB_API}/createInvoice").mock(return_value=httpx.Response(200, text="<html>"))
    config = Settings(bot_token=TEST_TOKEN, cryptobot_api_base=CB_API, cryptobot_token=CB_TOKEN)
    with pytest.raises(Notice):
        await new_topup(uow, config, 77, 1000, "cryptobot")
    topup = await uow.topups.get(1)
    assert topup is not None and (topup.status, topup.external_id) == ("failed", None)


@respx.mock
async def test_invoice_answer_without_id_or_link_fails_the_topup(uow: Uow) -> None:
    uow.add(User(id=77))
    await uow.flush()
    config = Settings(bot_token=TEST_TOKEN, cryptobot_api_base=CB_API, cryptobot_token=CB_TOKEN)
    route = respx.post(f"{CB_API}/createInvoice")
    for result in ({"bot_invoice_url": "https://pay/1"}, {"invoice_id": 1}, "x"):
        route.respond(json={"ok": True, "result": result})
        with pytest.raises(Notice):
            await new_topup(uow, config, 77, 1000, "cryptobot")
    topups = [await uow.topups.get(n) for n in (1, 2, 3)]
    assert [(t.status, t.external_id) for t in topups if t] == [("failed", None)] * 3


@respx.mock
async def test_odd_shapes_become_payment_errors() -> None:
    respx.post(f"{CB_API}/getInvoices").respond(json={"ok": True, "result": "x"})
    with pytest.raises(PaymentError):
        await CryptoBot(CB_API, CB_TOKEN).get_invoice("1")
    respx.post(f"{CB_API}/getInvoices").respond(json={"ok": True, "result": {"items": [1]}})
    with pytest.raises(BadReply):  # only this request is affected, not the whole provider
        await CryptoBot(CB_API, CB_TOKEN).get_invoice("1")
