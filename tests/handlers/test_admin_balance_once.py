"""The admin's manual balance change: applied once per entry, and never absurdly large."""

import asyncio

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import TopUp
from shop_bot.handlers.admin.common import adm
from shop_bot.repos.uow import Uow
from tests.handlers.harness import USER_ID, Chatter


@pytest.fixture
def sessionmaker(filedb: async_sessionmaker) -> async_sessionmaker:
    """A file database: two updates at once get their own connections, as in production."""
    return filedb


async def _balance(maker: async_sessionmaker) -> int:
    async with maker() as session:
        user = await Uow(session).users.get(USER_ID)
        assert user is not None
        return user.balance_cents


def _sent(chatter: Chatter) -> list[str]:
    return [c.text or "" for c in chatter.session.calls if type(c).__name__ == "SendMessage"]


async def _ask_change(admin: Chatter, client: Chatter, amount: str) -> str:
    await client.say("/start")
    await admin.say("/admin")
    await admin.press_data(adm("clients", "balance", USER_ID))
    await admin.say(amount)
    return admin.callback_for("Без комментария")


async def test_no_comment_button_applies_once(
    admin: Chatter, client: Chatter, sessionmaker
) -> None:
    data = await _ask_change(admin, client, "5")
    assert not data.endswith(":500")  # the amount stays on the server, not in the button
    await admin.press_data(data)
    await admin.press_data(data)  # the same button again: a stale message
    assert await _balance(sessionmaker) == 500
    assert any("Кнопка устарела" in a for a in admin.alerts())


async def test_double_tap_at_once_applies_once(
    admin: Chatter, client: Chatter, sessionmaker
) -> None:
    data = await _ask_change(admin, client, "5")
    await asyncio.gather(admin.press_data(data), admin.press_data(data))
    assert await _balance(sessionmaker) == 500


async def test_cancel_drops_the_pending_change(
    admin: Chatter, client: Chatter, sessionmaker
) -> None:
    data = await _ask_change(admin, client, "5")
    await admin.press("Отмена")
    await admin.press_data(data)
    assert await _balance(sessionmaker) == 0


async def test_manual_change_is_capped(admin: Chatter, client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    await admin.say("/admin")
    await admin.press_data(adm("clients", "balance", USER_ID))
    await admin.say("100000000000000000")
    assert any("Не больше $100 000" in t for t in _sent(admin))
    await admin.say("100000")
    await admin.press("Без комментария")
    assert await _balance(sessionmaker) == 10_000_000


async def test_new_star_price_closes_open_stars_invoices(admin: Chatter, sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.touch(USER_ID, "u", "U", None)
        session.add(TopUp(user_id=USER_ID, method="stars", amount_cents=1_000, stars=770))
        await uow.commit()
    await admin.say("/admin")
    await admin.press("⚙️ Настройки")
    await admin.press("💳 Пополнение баланса")
    await admin.press("Цена одной звезды")
    await admin.say("0.02")
    async with sessionmaker() as session:
        topup = await Uow(session).topups.get(1)
        assert topup is not None and topup.status == "expired"
