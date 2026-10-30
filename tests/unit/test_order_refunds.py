"""Refunds on a real file DB: one winner between "done" and a refund, and no bonus kept."""

from datetime import datetime
from types import SimpleNamespace

import pytest
from aiogram import Bot
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.catalog import Product
from shop_bot.db.models.shop import BalanceOp
from shop_bot.handlers.admin.orders import _done
from shop_bot.handlers.admin.settings import BY_KEY, parse_option
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.notify import order_actions
from shop_bot.services.shop import buy, refund
from tests.handlers.harness import TEST_TOKEN, USER_ID, RecordingSession

REF_ID = 2002


async def _users(maker: async_sessionmaker, buyer_cents: int, referred: bool = True) -> None:
    async with maker() as s:
        uow = Uow(s)
        await uow.users.touch(REF_ID, "r", "R", None)
        await uow.users.touch(USER_ID, "u", "U", None)
        buyer = await uow.users.get(USER_ID)
        assert buyer is not None
        buyer.balance_cents = buyer_cents
        buyer.referrer_id = REF_ID if referred else None
        await uow.commit()


async def _price(maker: async_sessionmaker, name: str, cents: int) -> int:
    async with maker() as s:
        product = await s.scalar(select(Product).where(Product.name == name))
        assert product is not None
        product.price_cents = cents
        await s.commit()
        return product.id


async def _user(maker: async_sessionmaker, user_id: int) -> tuple[int, int, int]:
    async with maker() as s:
        user = await Uow(s).users.get(user_id)
        assert user is not None
        return user.balance_cents, user.debt_cents, user.ref_earned_cents


async def _buy(maker: async_sessionmaker, user_id: int, product_id: int) -> int:
    async with maker() as s:
        return (await buy(Uow(s), user_id, product_id, datetime.now())).id


async def _refund(maker: async_sessionmaker, order_id: int) -> bool:
    async with maker() as s:
        uow = Uow(s)
        order = await uow.orders.get(order_id)
        assert order is not None
        return await refund(uow, order)


async def test_spent_referral_bonus_becomes_a_debt_paid_from_the_next_credit(filedb) -> None:
    await _users(filedb, 100_000)
    manual = await _price(filedb, "Товар 2", 20_000)  # 5% -> a $10 bonus
    auto = await _price(filedb, "Товар 1", 1_000)
    order = await _buy(filedb, USER_ID, manual)
    await _buy(filedb, REF_ID, auto)  # the referrer spends the bonus at once
    assert await _refund(filedb, order)
    assert await _user(filedb, USER_ID) == (100_000, 0, 0)
    assert await _user(filedb, REF_ID) == (0, 1_000, 0)  # owes the bonus, earned back to 0
    async with filedb() as s:
        uow = Uow(s)
        await uow.users.add_balance(REF_ID, 1_500, kind="topup")
        await uow.commit()
        kinds = [
            (op.kind, op.delta_cents)
            for op in (
                await s.scalars(
                    select(BalanceOp).where(BalanceOp.user_id == REF_ID).order_by(BalanceOp.id)
                )
            ).all()
        ]
    assert await _user(filedb, REF_ID) == (500, 0, 0)
    assert kinds[-2:] == [("topup", 1_500), ("debt", -1_000)]


async def test_unspent_bonus_is_simply_taken_back(filedb) -> None:
    await _users(filedb, 100_000)
    order = await _buy(filedb, USER_ID, await _price(filedb, "Товар 2", 20_000))
    assert await _refund(filedb, order)
    assert await _user(filedb, REF_ID) == (0, 0, 0)


async def test_ref_percent_is_capped_at_50() -> None:
    assert parse_option(BY_KEY["ref_percent"], "50") == "50"
    assert parse_option(BY_KEY["ref_percent"], "0") == "0"
    for raw in ("51", "300", "-5", "abc"):
        with pytest.raises(Notice):
            parse_option(BY_KEY["ref_percent"], raw)


async def test_done_after_a_committed_refund_changes_nothing(filedb) -> None:
    """Admin A read the order for "✅ Выполнен"; admin B's refund commits in between."""
    await _users(filedb, 10_000, referred=False)
    order_id = await _buy(filedb, USER_ID, await _price(filedb, "Товар 2", 200))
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
    assert await _user(filedb, USER_ID) == (10_000, 0, 0)


async def test_refund_after_done_from_a_stale_read_refunds_once(filedb) -> None:
    await _users(filedb, 10_000, referred=False)
    order_id = await _buy(filedb, USER_ID, await _price(filedb, "Товар 2", 200))
    async with filedb() as sa, filedb() as sb:
        ua, ub = Uow(sa), Uow(sb)
        first, second = await ua.orders.get(order_id), await ub.orders.get(order_id)
        assert first is not None and second is not None
        assert await refund(ua, first)
        assert not await refund(ub, second)  # its copy still says "pending"
        assert second.status == "cancelled"
    assert await _user(filedb, USER_ID) == (10_000, 0, 0)


async def test_invoice_lifetime_stays_within_cryptobot_limits() -> None:
    # CryptoBot refuses expires_in of 0 or over 31 days, which would break every new invoice.
    assert parse_option(BY_KEY["invoice_minutes"], "1") == "1"
    assert parse_option(BY_KEY["invoice_minutes"], "44640") == "44640"
    for raw in ("0", "44641", "50000", "-5", "abc", ""):
        with pytest.raises(Notice):
            parse_option(BY_KEY["invoice_minutes"], raw)
