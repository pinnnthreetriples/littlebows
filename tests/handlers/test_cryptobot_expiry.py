"""Crypto Pay says the invoice expired: the top-up follows at once, the buyer can renew in a tap."""

import json
import logging
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from itertools import count

import httpx
import pytest
import respx
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import TopUp
from shop_bot.keyboards.callbacks import AmountCb, SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services.jobs import tick
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter

CB_API = "https://cb.test/api"
CB_TOKEN = "cb-token"  # noqa: S105 - fake test token


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        seed_demo=True,
        cryptobot_token=CB_TOKEN,
        cryptobot_api_base=CB_API,
    )


@dataclass
class FakeCryptoBot:
    """Crypto Pay as the provider reports it: one status for every invoice, or none at all."""

    created: respx.Route
    status: str = "active"
    known: bool = True


def _mock_cryptobot() -> FakeCryptoBot:
    ids = count(77)

    def create(_request: httpx.Request) -> httpx.Response:
        n = next(ids)
        url = f"https://t.me/CryptoBot?start=IV{n}"
        return httpx.Response(
            200, json={"ok": True, "result": {"invoice_id": n, "bot_invoice_url": url}}
        )

    def poll(request: httpx.Request) -> httpx.Response:
        wanted = int(json.loads(request.content)["invoice_ids"])
        items = [{"invoice_id": wanted, "status": fake.status}] if fake.known else []
        return httpx.Response(200, json={"ok": True, "result": {"items": items}})

    fake = FakeCryptoBot(respx.post(f"{CB_API}/createInvoice").mock(side_effect=create))
    respx.post(f"{CB_API}/getInvoices").mock(side_effect=poll)
    return fake


async def _open_topups(maker: async_sessionmaker) -> list[TopUp]:
    async with maker() as session:
        return await Uow(session).topups.open_for(USER_ID)


async def _status(maker: async_sessionmaker, topup_id: int) -> str:
    async with maker() as session:
        topup = await Uow(session).topups.get(topup_id)
        assert topup is not None
        return topup.status


async def _balance(maker: async_sessionmaker) -> int:
    async with maker() as session:
        user = await Uow(session).users.get(USER_ID)
        assert user is not None
        return user.balance_cents


async def _set(maker: async_sessionmaker, **values: str) -> None:
    async with maker() as session:
        uow = Uow(session)
        for key, value in values.items():
            await uow.settings.set(key, value)
        await uow.commit()


async def _add(maker: async_sessionmaker, minutes_ago: int, n: int, status: str = "pending") -> int:
    created = datetime.now(UTC).replace(tzinfo=None) - timedelta(minutes=minutes_ago)
    async with maker() as session:
        # Like new_topup: the lifetime is fixed on the row when the invoice is issued.
        minutes = await Uow(session).settings.get_int("invoice_minutes")
        topup = TopUp(
            user_id=USER_ID,
            method="cryptobot",
            amount_cents=500,
            external_id=f"cb:{n}",
            pay_url=f"https://t.me/CryptoBot?start=IV{n}",
            status=status,
            created_at=created,
            expires_at=created + timedelta(minutes=minutes),
        )
        session.add(topup)
        await session.commit()
        return topup.id


def _link(client: Chatter) -> str:
    return client.markup().inline_keyboard[0][0].url or ""


@respx.mock
async def test_check_on_expired_invoice_offers_a_new_one(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _set(sessionmaker, invoice_minutes="30")
    fake = _mock_cryptobot()
    await client.say("/start")
    await client.press_data(AmountCb(cents=1250, method="cryptobot").pack())
    assert "Счёт на $12.50" in client.text() and "Счёт действует 30 минут." in client.text()
    fake.status = "expired"
    await client.press("🔄 Проверить оплату")
    assert "Срок действия счёта истёк" in client.text()
    assert client.buttons() == ["🔁 Создать новый счёт", "⬅️ Другой способ"]
    assert await _open_topups(sessionmaker) == []
    fake.status = "active"
    await client.press("🔁 Создать новый счёт")
    assert fake.created.call_count == 2
    assert "Счёт на $12.50" in client.text() and "IV78" in _link(client)


@respx.mock
async def test_check_on_already_expired_topup_shows_the_notice_again(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    fake = _mock_cryptobot()
    await client.say("/start")
    topup_id = await _add(sessionmaker, 5, 77, status="expired")
    fake.known = False  # the provider knows nothing, our own row says expired
    await client.press_data(SysCb(name="check_topup", arg=topup_id).pack())
    assert "Срок действия счёта истёк" in client.text()


@respx.mock
async def test_job_expires_the_topup_when_the_provider_says_expired(
    bot: Bot, client: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    fake = _mock_cryptobot()
    await client.say("/start")
    fresh = await _add(sessionmaker, 5, 77)  # far inside the grace window
    fake.status = "expired"
    await tick(bot, sessionmaker, config)
    assert await _status(sessionmaker, fresh) == "expired"


@respx.mock
async def test_job_keeps_the_topup_when_the_provider_does_not_know_it(
    bot: Bot,
    client: Chatter,
    sessionmaker: async_sessionmaker,
    config: Settings,
    caplog: pytest.LogCaptureFixture,
) -> None:
    fake = _mock_cryptobot()
    await client.say("/start")
    fresh = await _add(sessionmaker, 5, 77)
    fake.known = False
    with caplog.at_level(logging.WARNING):
        await tick(bot, sessionmaker, config)
    assert await _status(sessionmaker, fresh) == "pending"
    assert "does not know the invoice" in caplog.text and CB_TOKEN not in caplog.text


@respx.mock
async def test_near_expiry_invoices_are_not_shown_again(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    fake = _mock_cryptobot()
    await client.say("/start")
    await _set(sessionmaker, invoice_minutes="60")
    for n in (1, 2, 3):
        await _add(sessionmaker, 55, n)  # 5 minutes left: under the 10 minute floor
    await client.press_data(AmountCb(cents=500, method="cryptobot").pack())
    assert fake.created.call_count == 1 and "IV77" in _link(client)


@respx.mock
async def test_invoice_with_enough_lifetime_is_still_reused(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    fake = _mock_cryptobot()
    await client.say("/start")
    await _set(sessionmaker, invoice_minutes="60")
    for n in (1, 2, 3):
        await _add(sessionmaker, 20, n)  # 40 minutes left
    await client.press_data(AmountCb(cents=500, method="cryptobot").pack())
    assert fake.created.call_count == 0 and "Счёт действует 40 минут." in client.text()


@respx.mock
async def test_late_paid_invoice_is_credited_once(
    bot: Bot, client: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    fake = _mock_cryptobot()
    await client.say("/start")
    topup_id = await _add(sessionmaker, 90, 77, status="expired")
    fake.status = "paid"
    check = SysCb(name="check_topup", arg=topup_id).pack()
    await client.press_data(check)
    await client.press_data(check)
    await tick(bot, sessionmaker, config)
    assert await _status(sessionmaker, topup_id) == "paid"
    assert await _balance(sessionmaker) == 500
