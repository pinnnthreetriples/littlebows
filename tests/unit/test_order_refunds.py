"""Refunds on a real file DB: one winner between "done" and a refund."""

from types import SimpleNamespace

import pytest
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import Order
from shop_bot.handlers.admin.orders import _done
from shop_bot.handlers.admin.settings import BY_KEY, parse_option
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.notify import order_actions
from shop_bot.services.shop import refund
from tests.handlers.harness import TEST_TOKEN, USER_ID, RecordingSession


async def _user(maker: async_sessionmaker, user_id: int) -> tuple[int, int]:
    async with maker() as s:
        user = await Uow(s).users.get(user_id)
        assert user is not None
        return user.balance_cents, user.debt_cents


async def _pending_order(maker: async_sessionmaker, cents: int) -> int:
    """A paid order that waits for the manager: 10 000 cents on the balance, `cents` of them spent."""
    async with maker() as s:
        uow = Uow(s)
        await uow.users.touch(USER_ID, "u", "U", None)
        order = await uow.orders.add(
            Order(
                user_id=USER_ID,
                product_name="Заказ",
                price_cents=cents,
                total_cents=cents,
                status="pending",
            )
        )
        await uow.users.add_balance(USER_ID, 10_000, kind="admin", admin_id=1)
        await uow.users.add_balance(USER_ID, -cents, kind="purchase", order_id=order.id)
        await uow.commit()
        return order.id


async def _refund(maker: async_sessionmaker, order_id: int) -> bool:
    async with maker() as s:
        uow = Uow(s)
        order = await uow.orders.get(order_id)
        assert order is not None
        return await refund(uow, order)


async def test_done_after_a_committed_refund_changes_nothing(filedb) -> None:
    """Admin A read the order for "✅ Выполнен"; admin B's refund commits in between."""
    order_id = await _pending_order(filedb, 200)
    shop = Bot(TEST_TOKEN, session=RecordingSession())
    async with filedb() as sa:
        ua = Uow(sa)
        stale = await ua.orders.get(order_id)
        assert stale is not None and stale.status == "pending"
        assert await _refund(filedb, order_id)
        with pytest.raises(Notice):
            await _done(SimpleNamespace(uow=ua, bot=shop), stale)  # type: ignore[arg-type]
    async with filedb() as s:
        order = await Uow(s).orders.get(order_id)
        assert order is not None and order.status == "cancelled"
        assert all(":refund:" not in (b.callback or "") for r in order_actions(order) for b in r)
    assert not await _refund(filedb, order_id)  # a second refund is refused
    assert await _user(filedb, USER_ID) == (10_000, 0)


async def test_refund_after_done_from_a_stale_read_refunds_once(filedb) -> None:
    order_id = await _pending_order(filedb, 200)
    async with filedb() as sa, filedb() as sb:
        ua, ub = Uow(sa), Uow(sb)
        first, second = await ua.orders.get(order_id), await ub.orders.get(order_id)
        assert first is not None and second is not None
        assert await refund(ua, first)
        assert not await refund(ub, second)  # its copy still says "pending"
        assert second.status == "cancelled"
    assert await _user(filedb, USER_ID) == (10_000, 0)


async def test_invoice_lifetime_stays_within_cryptobot_limits() -> None:
    # CryptoBot refuses expires_in of 0 or over 31 days, which would break every new invoice.
    assert parse_option(BY_KEY["invoice_minutes"], "1") == "1"
    assert parse_option(BY_KEY["invoice_minutes"], "44640") == "44640"
    for raw in ("0", "44641", "50000", "-5", "abc", ""):
        with pytest.raises(Notice):
            parse_option(BY_KEY["invoice_minutes"], raw)
