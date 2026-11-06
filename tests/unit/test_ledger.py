"""Every balance change writes exactly one op, in the same transaction as the balance."""

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import BalanceOp, Order, TopUp, User
from shop_bot.payments.credit import credit
from shop_bot.repos.uow import Uow
from shop_bot.repos.users import InsufficientFunds
from shop_bot.repos.videos import VideoRepo
from shop_bot.services import shop
from shop_bot.services.shop import refund
from shop_bot.services.videos import buy_videos

BUYER = 77
LINKS = [f"https://mega.nz/{n}" for n in range(5)]


async def _users(maker: async_sessionmaker, buyer: int = 0) -> None:
    async with maker() as session:
        session.add(User(id=BUYER, balance_cents=buyer))
        await VideoRepo(session).add_links(LINKS)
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
        order = await buy_videos(Uow(session), BUYER, 1, 100)
    assert [_shape(o) for o in await _ops(sessionmaker, BUYER)] == [
        ("purchase", -100, 900, None, order.id)
    ]


async def test_refund_returns_the_money_once(sessionmaker: async_sessionmaker) -> None:
    await _users(sessionmaker, buyer=1000)
    async with sessionmaker() as session:
        uow = Uow(session)
        order = await buy_videos(uow, BUYER, 2, 200)
        assert await refund(uow, order) is True
        assert await refund(uow, order) is False
    oid = order.id
    assert [_shape(o) for o in await _ops(sessionmaker, BUYER)] == [
        ("purchase", -200, 800, None, oid),
        ("refund", 200, 1000, None, oid),
    ]


async def test_taking_back_never_goes_below_zero_and_the_rest_is_a_debt(
    sessionmaker: async_sessionmaker,
) -> None:
    await _users(sessionmaker, buyer=1000)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.add_balance(BUYER, -993, kind="other")  # most of it is spent
        debt = await uow.users.take_back(BUYER, 10, kind="stars_refund", refs={"note": None})
        await uow.commit()
    assert debt == 3
    ops = await _ops(sessionmaker, BUYER)
    assert [(o.delta_cents, o.balance_after_cents) for o in ops] == [(-993, 7), (-7, 0)]
    async with sessionmaker() as session:
        user = await session.get(User, BUYER)
        assert user is not None and user.debt_cents == 3  # paid off by the next credit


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
            await buy_videos(Uow(session), BUYER, 1, 100)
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

    monkeypatch.setattr(VideoRepo, "issue", boom)
    async with sessionmaker() as session:
        with pytest.raises(RuntimeError):
            await buy_videos(Uow(session), BUYER, 1, 100)  # the session closes without a commit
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
