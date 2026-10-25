import httpx
import pytest
import respx

from shop_bot.config import Settings
from shop_bot.db.models.shop import TopUp, User
from shop_bot.payments.credit import credit
from shop_bot.payments.cryptobot.client import CryptoBot
from shop_bot.payments.errors import PaymentError
from shop_bot.payments.orbchain.client import OrbChain, OrbChainError, credited_usd, is_paid
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.topup import new_topup
from tests.handlers.harness import TEST_TOKEN

API = "https://orb.test"


async def _topup(uow: Uow, referrer: int | None = None) -> TopUp:
    if referrer is not None:
        uow.add(User(id=referrer))
        await uow.flush()
    uow.add(User(id=77, referrer_id=referrer))
    await uow.flush()
    return await uow.topups.add(
        TopUp(user_id=77, method="crypto", external_id="orb:t1", amount_cents=6000)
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


def test_credited_amount_counts_only_credited_transactions() -> None:
    payload = {
        "transactions": [
            {"status": "CREDITED", "amount_usd": "10"},
            {"status": "PENDING", "amount_usd": "50"},
        ]
    }
    assert credited_usd(payload) == 10.0
    assert credited_usd({"transactions": [{"status": "PENDING"}]}) == 0.0
    assert credited_usd({}) is None
    assert is_paid({"status": "Paid"}) and not is_paid({"status": "waiting"})


@respx.mock
async def test_orbchain_invoice_and_status() -> None:
    respx.post(f"{API}/v1/payment/invoice").respond(
        json={"data": {"track_id": "t1", "payment_url": "https://pay/t1"}}
    )
    respx.get(f"{API}/v1/payment/t1").respond(json={"data": {"status": "paid"}})
    client = OrbChain(API, "key")
    invoice = await client.create_invoice(12.345, "topup-1", "Пополнение", 15)
    sent = respx.calls[0].request
    assert sent.headers["merchant_api_key"] == "key"
    assert b'"amount":"12.35"' in sent.content.replace(b" ", b"")
    assert invoice["payment_url"] == "https://pay/t1"
    assert is_paid(await client.get_payment("t1"))


@respx.mock
async def test_orbchain_errors_are_wrapped() -> None:
    respx.post(f"{API}/v1/payment/invoice").respond(status_code=500)
    respx.get(f"{API}/v1/payment/x").mock(side_effect=httpx.ConnectError("down"))
    client = OrbChain(API, "key")
    with pytest.raises(OrbChainError):
        await client.create_invoice(1, "o", "d", 15)
    with pytest.raises(OrbChainError):
        await client.get_payment("x")


@respx.mock
async def test_malformed_invoice_answer_fails_the_topup(uow: Uow) -> None:
    uow.add(User(id=77))
    await uow.flush()
    respx.post(f"{API}/v1/payment/invoice").mock(return_value=httpx.Response(200, text="<html>"))
    config = Settings(bot_token=TEST_TOKEN, orbchain_api_base=API, orbchain_api_key="key")
    with pytest.raises(Notice):
        await new_topup(uow, config, 77, 1000, "crypto")
    topup = await uow.topups.get(1)
    assert topup is not None and (topup.status, topup.external_id) == ("failed", None)


@respx.mock
async def test_odd_shapes_become_payment_errors() -> None:
    respx.get(f"{API}/v1/payment/l").respond(json={"data": [1, 2]})
    respx.post("https://cb.test/api/getInvoices").respond(json={"ok": True, "result": "x"})
    with pytest.raises(PaymentError):
        await OrbChain(API, "key").get_payment("l")
    with pytest.raises(PaymentError):
        await CryptoBot("https://cb.test/api", "t").get_invoice("1")
    for payload in ({"amount_usd": "abc"}, {"transactions": ["x"]}, {"amount_usd": "nan"}):
        with pytest.raises(PaymentError):
            credited_usd(payload)
