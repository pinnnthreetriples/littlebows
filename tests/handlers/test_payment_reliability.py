"""A Crypto Pay payment is never lost to a cancel, and the closed invoices behave honestly."""

import logging

import pytest
import respx
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.keyboards.callbacks import AmountCb, CancelOpenCb, SysCb
from shop_bot.services.jobs import tick
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, Chatter
from tests.handlers.test_cryptobot_expiry import CB_API, CB_TOKEN, _add, _balance, _status
from tests.handlers.test_open_invoices import _full, _mock

GRACE_MINUTES = 60 + 180  # the default invoice lifetime plus the poller's grace


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        seed_demo=True,
        cryptobot_token=CB_TOKEN,
        cryptobot_api_base=CB_API,
    )


@respx.mock
async def test_payment_during_the_cancel_is_credited_once_and_nothing_is_lost(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    fake = _mock()
    ids = await _full(client, sessionmaker)
    fake.paid_on_delete = {ids[1]}  # the buyer pays just as the invoice is deleted
    await client.press("✖️ Отменить все")
    assert await _balance(sessionmaker) == 500 and fake.created.call_count == 0
    statuses = [await _status(sessionmaker, i) for i in ids]
    assert statuses == ["cancelled", "paid", "cancelled"]  # unpaid ones stay polled, none is lost
    await client.press_data(CancelOpenCb(cents=1000, method="cryptobot").pack())
    assert await _balance(sessionmaker) == 500


@respx.mock
async def test_cancelled_invoice_is_still_polled_and_credited_when_paid_later(
    bot: Bot, client: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    fake = _mock()
    ids = await _full(client, sessionmaker)
    await client.press("✖️ Отменить все")
    assert [await _status(sessionmaker, i) for i in ids] == ["cancelled"] * 3
    fake.status[ids[0]] = "paid"
    await tick(bot, sessionmaker, config)
    assert await _status(sessionmaker, ids[0]) == "paid" and await _balance(sessionmaker) == 500


@respx.mock
async def test_cancelled_invoice_expires_after_the_grace_window(
    bot: Bot, client: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    _mock()
    await client.say("/start")
    inside = await _add(sessionmaker, GRACE_MINUTES - 30, 1, status="cancelled")
    outside = await _add(sessionmaker, GRACE_MINUTES + 5, 2, status="cancelled")
    await tick(bot, sessionmaker, config)
    assert await _status(sessionmaker, inside) == "cancelled"
    assert await _status(sessionmaker, outside) == "expired"


@respx.mock
async def test_unknown_deleted_invoice_is_not_a_warning_for_cancelled_rows(
    bot: Bot,
    client: Chatter,
    sessionmaker: async_sessionmaker,
    config: Settings,
    caplog: pytest.LogCaptureFixture,
) -> None:
    _mock()
    await client.say("/start")
    await _add(sessionmaker, 5, 1, status="cancelled")
    await _add(sessionmaker, 5, 2, status="abandoned")
    respx.post(f"{CB_API}/getInvoices").respond(json={"ok": True, "result": {"items": []}})
    with caplog.at_level(logging.WARNING):
        await tick(bot, sessionmaker, config)
    assert "does not know" not in caplog.text


@respx.mock
async def test_abandoned_invoices_count_toward_the_limit_but_are_not_offered(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    fake = _mock()
    await client.say("/start")
    for n in (1, 2, 3):
        await _add(sessionmaker, 10, n, status="abandoned")
    await client.press_data(AmountCb(cents=1000, method="cryptobot").pack())
    assert fake.created.call_count == 0
    assert not any("Продолжить оплату" in b for b in client.buttons())


@respx.mock
async def test_check_on_a_cancelled_invoice_says_so_and_offers_a_new_one(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    _mock()
    await client.say("/start")
    topup_id = await _add(sessionmaker, 5, 1, status="cancelled")
    await client.press_data(SysCb(name="check_topup", arg=topup_id).pack())
    assert "Этот счёт отменён." in client.text()
    assert client.buttons() == ["🔁 Создать новый счёт", "⬅️ Другой способ"]


@respx.mock
async def test_check_on_a_cancelled_invoice_credits_money_that_arrived(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    fake = _mock()
    await client.say("/start")
    topup_id = await _add(sessionmaker, 5, 1, status="abandoned")
    fake.status[1] = "paid"
    await client.press_data(SysCb(name="check_topup", arg=topup_id).pack())
    assert await _status(sessionmaker, topup_id) == "paid" and await _balance(sessionmaker) == 500


@pytest.mark.parametrize("data", ["am:1000:crypto", "pc:1000:crypto", "pr:x"])
async def test_stale_topup_buttons_get_a_clear_answer_and_the_topup_screen(
    client: Chatter, data: str
) -> None:
    await client.say("/start")
    await client.press_data(data)
    assert "Кнопка устарела — откройте пополнение заново." in client.alerts()
    assert "🤖 CryptoBot" in client.buttons()
