"""At the open-invoice limit the buyer gets a way out: resume an invoice or cancel and start over."""

import asyncio
import json
import logging
from dataclasses import dataclass, field
from itertools import count

import httpx
import pytest
import respx
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import TopUp, User
from shop_bot.keyboards.callbacks import AmountCb, CancelOpenCb, ResumeCb
from shop_bot.repos.uow import Uow
from shop_bot.services import topup_cancel
from shop_bot.services.looks import style_key
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, Chatter
from tests.handlers.test_cryptobot_expiry import (
    CB_API,
    CB_TOKEN,
    _add,
    _balance,
    _link,
    _set,
    _status,
)


@pytest.fixture
def sessionmaker(filedb: async_sessionmaker) -> async_sessionmaker:
    """A file database: the double tap's two updates get their own connections, as in
    production. A shared in-memory connection lets one update roll back the other's work."""
    return filedb


LIMIT = "У вас есть неоплаченные счета:"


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
class Provider:
    created: respx.Route
    deleted: list[int] = field(default_factory=list)
    status: dict[int, str] = field(default_factory=dict)
    delete_ok: bool = True
    paid_on_delete: set[int] = field(default_factory=set)  # paid in the very moment of the delete


def _mock() -> Provider:
    ids = count(77)

    def create(_request: httpx.Request) -> httpx.Response:
        n = next(ids)
        url = f"https://t.me/CryptoBot?start=IV{n}"
        return httpx.Response(
            200, json={"ok": True, "result": {"invoice_id": n, "bot_invoice_url": url}}
        )

    def poll(request: httpx.Request) -> httpx.Response:
        wanted = int(json.loads(request.content)["invoice_ids"])
        item = {"invoice_id": wanted, "status": fake.status.get(wanted, "active")}
        return httpx.Response(200, json={"ok": True, "result": {"items": [item]}})

    def delete(request: httpx.Request) -> httpx.Response:
        if not fake.delete_ok:
            return httpx.Response(500, json={"ok": False})
        invoice_id = json.loads(request.content)["invoice_id"]
        fake.deleted.append(invoice_id)
        if invoice_id in fake.paid_on_delete:
            fake.status[invoice_id] = "paid"
        return httpx.Response(200, json={"ok": True, "result": True})

    fake = Provider(respx.post(f"{CB_API}/createInvoice").mock(side_effect=create))
    respx.post(f"{CB_API}/getInvoices").mock(side_effect=poll)
    respx.post(f"{CB_API}/deleteInvoice").mock(side_effect=delete)
    return fake


async def _full(client: Chatter, sessionmaker: async_sessionmaker, ago: int = 12) -> list[int]:
    """Three open invoices (48 minutes left at the default 60), then a fourth request."""
    await client.say("/start")
    ids = [await _add(sessionmaker, ago, n) for n in (1, 2, 3)]
    await client.press_data(AmountCb(cents=1000, method="cryptobot").pack())
    return ids


@respx.mock
async def test_limit_shows_invoices_with_resume_and_cancel(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    fake = _mock()
    await _full(client, sessionmaker)
    assert fake.created.call_count == 0
    assert LIMIT in client.text() and "• $5 — действует ещё 48 мин" in client.text()
    assert client.buttons().count("💳 Продолжить оплату $5") == 3
    assert "✖️ Отменить все и создать на $10" in client.buttons()
    assert "Другой способ" in client.buttons()


@respx.mock
async def test_stale_cancel_below_the_limit_reuses_the_invoice(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    fake = _mock()
    await _full(client, sessionmaker)
    await client.press("✖️ Отменить все")
    await client.press_data(CancelOpenCb(cents=1000, method="cryptobot").pack())
    assert fake.created.call_count == 1 and "IV77" in _link(client)


@respx.mock
async def test_resume_opens_the_same_invoice(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    fake = _mock()
    ids = await _full(client, sessionmaker)
    await client.press_data(ResumeCb(topup_id=ids[1]).pack())
    assert _link(client).endswith("IV2") and "Счёт на $5" in client.text()
    assert "🔄 Проверить оплату" in client.buttons() and fake.created.call_count == 0


@respx.mock
async def test_resume_of_a_foreign_or_closed_topup_is_refused(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    _mock()
    ids = await _full(client, sessionmaker)
    async with sessionmaker() as session:
        session.add(User(id=2002, first_name="Чужой"))
        await session.flush()
        foreign = TopUp(user_id=2002, method="cryptobot", amount_cents=500, pay_url="u")
        session.add(foreign)
        await session.commit()
        foreign_id = foreign.id
    await client.press_data(ResumeCb(topup_id=foreign_id).pack())
    assert client.alerts()[-1].startswith("Этот счёт уже недоступен")
    await _set_status(sessionmaker, ids[0], "paid")
    await client.press_data(ResumeCb(topup_id=ids[0]).pack())
    assert client.alerts()[-1].startswith("Этот счёт уже недоступен")


async def _set_status(maker: async_sessionmaker, topup_id: int, status: str) -> None:
    async with maker() as session:
        topup = await Uow(session).topups.get(topup_id)
        assert topup is not None
        topup.status = status
        await session.commit()


@respx.mock
async def test_cancel_deletes_at_the_provider_and_creates_the_new_invoice(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    fake = _mock()
    ids = await _full(client, sessionmaker)
    await client.press("✖️ Отменить все")
    assert sorted(fake.deleted) == [1, 2, 3] and fake.created.call_count == 1
    assert [await _status(sessionmaker, i) for i in ids] == ["cancelled"] * 3
    assert "Счёт на $10" in client.text() and "IV77" in _link(client)


@respx.mock
async def test_cancel_keeps_the_row_payable_when_the_provider_call_fails(
    client: Chatter, sessionmaker: async_sessionmaker, caplog: pytest.LogCaptureFixture
) -> None:
    fake = _mock()
    fake.delete_ok = False
    ids = await _full(client, sessionmaker)
    with caplog.at_level(logging.WARNING):
        await client.press("✖️ Отменить все")
    assert [await _status(sessionmaker, i) for i in ids] == ["abandoned"] * 3
    assert "did not delete" in caplog.text and CB_TOKEN not in caplog.text
    assert fake.created.call_count == 0  # the abandoned rows still count toward the limit
    fake.status[2] = "paid"  # money arrives on a row we cancelled: it is still credited
    await client.press_data(f"s:check_topup:{ids[1]}")
    assert await _status(sessionmaker, ids[1]) == "paid" and await _balance(sessionmaker) == 500


@respx.mock
async def test_cancel_credits_a_paid_invoice_and_creates_nothing(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    fake = _mock()
    ids = await _full(client, sessionmaker)
    fake.status[2] = "paid"
    await client.press("✖️ Отменить все")
    assert await _balance(sessionmaker) == 500
    assert await _status(sessionmaker, ids[1]) == "paid"
    assert fake.created.call_count == 0 and fake.deleted == []
    assert [await _status(sessionmaker, i) for i in (ids[0], ids[2])] == ["pending"] * 2
    await client.press_data(CancelOpenCb(cents=1000, method="cryptobot").pack())
    assert await _balance(sessionmaker) == 500  # credited once, not twice


@respx.mock
async def test_expired_and_nearly_expired_invoices_are_not_listed(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    _mock()
    await _set(sessionmaker, invoice_minutes="60")
    await client.say("/start")
    await _add(sessionmaker, 20, 1)  # 40 minutes left
    await _add(sessionmaker, 55, 2)  # 5 minutes left
    await _add(sessionmaker, 70, 3)  # dead at the provider, still pending here
    await client.press_data(AmountCb(cents=1000, method="cryptobot").pack())
    assert client.text().count("• ") == 1 and "40 мин" in client.text()
    assert client.buttons().count("💳 Продолжить оплату $5") == 1


@respx.mock
async def test_look_styles_of_the_new_buttons(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    _mock()
    await _full(client, sessionmaker)
    rows = {b.text: b for r in client.markup().inline_keyboard for b in r}
    assert rows["💳 Продолжить оплату $5"].style == "success"
    assert rows["✖️ Отменить все и создать на $10"].style == "danger"
    await _set(sessionmaker, **{style_key("pay_cancel"): "primary"})
    await client.press_data(AmountCb(cents=1000, method="cryptobot").pack())
    rows = {b.text: b for r in client.markup().inline_keyboard for b in r}
    assert rows["✖️ Отменить все и создать на $10"].style == "primary"


@respx.mock
async def test_new_looks_are_listed_in_the_admin_buttons_panel(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/admin")
    await admin.press("🎨 Тексты и кнопки")
    await admin.press("Счёт: есть неоплаченные")
    await admin.press("🔘 Кнопки экрана")
    assert "⚙️ Продолжить оплату счёта" in admin.buttons()
    assert "⚙️ Отменить счета и создать новый" in admin.buttons()


@respx.mock
async def test_double_tap_creates_one_invoice(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    fake = _mock()
    await _full(client, sessionmaker)
    data = CancelOpenCb(cents=1000, method="cryptobot").pack()
    await asyncio.gather(client.press_data(data), client.press_data(data))
    await client.press_data(data)  # and a late third tap on the stale screen
    assert fake.created.call_count == 1


async def test_busy_guard_rejects_a_second_entry() -> None:
    assert topup_cancel.try_enter(5) and not topup_cancel.try_enter(5)
    topup_cancel.leave(5)
    assert topup_cancel.try_enter(5)
    topup_cancel.leave(5)
