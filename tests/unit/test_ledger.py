"""Every balance change writes exactly one op, in the same transaction as the balance."""

from datetime import datetime

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import BalanceOp, Order, TopUp, User
from shop_bot.payments.credit import credit
from shop_bot.repos.uow import Uow
from shop_bot.repos.users import InsufficientFunds
from shop_bot.services import shop
from shop_bot.services.shop import buy, refund

NOW = datetime(2026, 10, 25, 12, 0)
BUYER, REFERRER = 77, 5


async def _users(maker: async_sessionmaker, buyer: int = 0, referrer: int = 0) -> None:
    async with maker() as session:
        session.add(User(id=REFERRER, balance_cents=referrer))
        await session.flush()
        session.add(User(id=BUYER, balance_cents=buyer, referrer_id=REFERRER))
        await session.commit()


async def _ops(maker: async_sessionmaker, user_id: int) -> list[BalanceOp]:
    async with maker() as session:
        stmt = select(BalanceOp).where(BalanceOp.user_id == user_id).order_by(BalanceOp.id)
        return list((await session.scalars(stmt)).all())


async def _balance(maker: async_sessionmaker, user_id: int) -> int:
    async with maker() as session:
        user = await session.get(User, user_id)
        assert user is not None
        return user.balance_cents


def _shape(op: BalanceOp) -> tuple:
    return (op.kind, op.delta_cents, op.balance_after_cents, op.topup_id, op.order_id)


async def test_topup_credit_writes_one_topup_op(sessionmaker: async_sessionmaker) -> None:
    await _users(sessionmaker, buyer=250)
    async with sessionmaker() as session:
        uow = Uow(session)
        topup = await uow.topups.add(
            TopUp(user_id=BUYER, method="cryptobot", external_id="cb:1", amount_cents=1000)
        )
        assert (await credit(uow, topup)).result == "paid"
        assert (await credit(uow, topup)).result == "duplicate"
        topup_id = topup.id
    assert [_shape(o) for o in await _ops(sessionmaker, BUYER)] == [
        ("topup", 1000, 1250, topup_id, None)
    ]


async def test_purchase_op_points_at_the_order(sessionmaker: async_sessionmaker) -> None:
    await _users(sessionmaker, buyer=1000)
    async with sessionmaker() as session:
        order = await buy(Uow(session), BUYER, 1, NOW)
    assert [_shape(o) for o in await _ops(sessionmaker, BUYER)] == [
        ("purchase", -100, 900, None, order.id)
    ]
    # The referrer's bonus is a separate "referral" op on the same order.
    assert [_shape(o) for o in await _ops(sessionmaker, REFERRER)] == [
        ("referral", 5, 5, None, order.id)
    ]


async def test_refund_returns_money_and_takes_the_bonus_back(
    sessionmaker: async_sessionmaker,
) -> None:
    await _users(sessionmaker, buyer=1000)
    async with sessionmaker() as session:
        uow = Uow(session)
        order = await buy(uow, BUYER, 2, NOW)
        assert await refund(uow, order) is True
        assert await refund(uow, order) is False
    oid = order.id
    assert [_shape(o) for o in await _ops(sessionmaker, BUYER)] == [
        ("purchase", -200, 800, None, oid),
        ("refund", 200, 1000, None, oid),
    ]
    assert [_shape(o) for o in await _ops(sessionmaker, REFERRER)] == [
        ("referral", 10, 10, None, oid),
        ("referral", -10, 0, None, oid),
    ]


async def test_taking_a_bonus_back_never_goes_below_zero_and_the_rest_is_a_debt(
    sessionmaker: async_sessionmaker,
) -> None:
    await _users(sessionmaker, buyer=1000)
    async with sessionmaker() as session:
        uow = Uow(session)
        order = await buy(uow, BUYER, 2, NOW)  # bonus 10
        await uow.users.add_balance(REFERRER, -7, kind="other")  # the referrer spent most of it
        await refund(uow, order)
    ops = await _ops(sessionmaker, REFERRER)
    assert [(o.delta_cents, o.balance_after_cents) for o in ops] == [(10, 10), (-7, 3), (-3, 0)]
    async with sessionmaker() as session:
        referrer = await session.get(User, REFERRER)
        assert referrer is not None and referrer.ref_earned_cents == 0
        assert referrer.debt_cents == 7  # the spent part, paid off by the next credit


async def test_insufficient_funds_changes_nothing(sessionmaker: async_sessionmaker) -> None:
    await _users(sessionmaker, buyer=50)
    async with sessionmaker() as session:
        with pytest.raises(InsufficientFunds):
            await Uow(session).users.add_balance(BUYER, -51, kind="admin", admin_id=1)
    assert await _ops(sessionmaker, BUYER) == []
    assert await _balance(sessionmaker, BUYER) == 50


async def test_buying_without_money_leaves_no_order_and_no_op(
    sessionmaker: async_sessionmaker,
) -> None:
    await _users(sessionmaker, buyer=50)
    async with sessionmaker() as session:
        with pytest.raises(shop.Notice, match="Недостаточно средств"):
            await buy(Uow(session), BUYER, 1, NOW)
    assert await _ops(sessionmaker, BUYER) == []
    async with sessionmaker() as session:
        assert list((await session.scalars(select(Order))).all()) == []


async def test_nothing_is_recorded_for_zero_or_unknown_user(
    sessionmaker: async_sessionmaker,
) -> None:
    await _users(sessionmaker, buyer=50)
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.users.add_balance(BUYER, 0, kind="other") is None
        assert await uow.users.add_balance(999, 100, kind="other") is None
        await uow.commit()
    assert await _ops(sessionmaker, BUYER) == []


async def test_rollback_leaves_neither_balance_nor_op(sessionmaker: async_sessionmaker) -> None:
    await _users(sessionmaker, buyer=50)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.add_balance(BUYER, 500, kind="admin", admin_id=1, note="x")
        await uow.rollback()
    assert await _ops(sessionmaker, BUYER) == []
    assert await _balance(sessionmaker, BUYER) == 50


async def test_failure_after_the_debit_leaves_neither_balance_nor_op(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await _users(sessionmaker, buyer=1000)

    async def boom(*_args: object) -> int:
        raise RuntimeError("crash between the debit and the commit")

    monkeypatch.setattr(shop, "_pay_referrer", boom)
    async with sessionmaker() as session:
        with pytest.raises(RuntimeError):
            await buy(Uow(session), BUYER, 1, NOW)  # the session closes without a commit
    assert await _ops(sessionmaker, BUYER) == []
    assert await _balance(sessionmaker, BUYER) == 1000
    async with sessionmaker() as session:
        assert list((await session.scalars(select(Order))).all()) == []


async def test_balance_after_follows_every_step_and_the_journal_reconciles(
    sessionmaker: async_sessionmaker,
) -> None:
    await _users(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        for delta in (500, -120, 30, -410):
            await uow.users.add_balance(BUYER, delta, kind="admin", admin_id=1)
        await uow.commit()
        assert await uow.ledger.total(BUYER) == await _balance(sessionmaker, BUYER) == 0
    ops = await _ops(sessionmaker, BUYER)
    assert [o.balance_after_cents for o in ops] == [500, 380, 410, 0]
    assert all(o.admin_id == 1 for o in ops)
