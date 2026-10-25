import httpx
import pytest
import respx

from shop_bot.config import Settings
from shop_bot.db.models.shop import TopUp, User
from shop_bot.payments.credit import credit
from shop_bot.payments.cryptobot.client import CryptoBot
from shop_bot.payments.errors import PaymentError
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.topup import new_topup
from tests.fake_cryptobot import CB_API, CB_TOKEN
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


@respx.mock
async def test_malformed_invoice_answer_fails_the_topup(uow: Uow) -> None:
    uow.add(User(id=77))
    await uow.flush()
    respx.post(f"{CB_API}/createInvoice").mock(return_value=httpx.Response(200, text="<html>"))
    config = Settings(bot_token=TEST_TOKEN, cryptobot_token=CB_TOKEN, cryptobot_api_base=CB_API)
    with pytest.raises(Notice):
        await new_topup(uow, config, 77, 1000, "cryptobot")
    topup = await uow.topups.get(1)
    assert topup is not None and (topup.status, topup.external_id) == ("failed", None)


@respx.mock
async def test_odd_shapes_become_payment_errors() -> None:
    respx.post(f"{CB_API}/getInvoices").respond(json={"ok": True, "result": "x"})
    with pytest.raises(PaymentError):
        await CryptoBot(CB_API, "t").get_invoice("1")
