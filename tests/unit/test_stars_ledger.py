"""A stars payment is journalled in balance_ops once, against the top-up that was credited."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import BalanceOp
from shop_bot.repos.uow import Uow
from shop_bot.services.stars_paid import stars_paid
from tests.unit.stars_fakes import CONFIG, OWNER, charged, invoice, payment, recording_bot


async def _ops(maker: async_sessionmaker, user_id: int) -> list[BalanceOp]:
    async with maker() as session:
        stmt = select(BalanceOp).where(BalanceOp.user_id == user_id).order_by(BalanceOp.id)
        return list((await session.scalars(stmt)).all())


async def _pay(maker: async_sessionmaker, payload: str, charge: str, total: int) -> None:
    async with maker() as session:
        await stars_paid(
            Uow(session), recording_bot(), CONFIG, payment(payload, charge, total), OWNER
        )


async def test_invoice_payment_writes_one_topup_op_and_redelivery_none(
    sessionmaker: async_sessionmaker,
) -> None:
    topup_id = await invoice(sessionmaker)
    await _pay(sessionmaker, f"topup-{topup_id}", "ch-1", 770)
    await _pay(sessionmaker, f"topup-{topup_id}", "ch-1", 770)  # redelivery
    [op] = await _ops(sessionmaker, OWNER)
    assert (op.kind, op.topup_id, op.delta_cents, op.balance_after_cents) == (
        "topup",
        topup_id,
        1000,
        1000,
    )


async def test_fallback_payment_records_the_topup_it_created(
    sessionmaker: async_sessionmaker,
) -> None:
    topup_id = await invoice(sessionmaker)
    await _pay(sessionmaker, f"topup-{topup_id}", "ch-1", 770)
    await _pay(sessionmaker, f"topup-{topup_id}", "ch-2", 500)  # a different amount: fallback
    await _pay(sessionmaker, f"topup-{topup_id}", "ch-2", 500)  # redelivery
    [extra] = await charged(sessionmaker, "ch-2")
    assert extra.id != topup_id
    first, second = await _ops(sessionmaker, OWNER)
    assert (first.topup_id, first.balance_after_cents) == (topup_id, 1000)
    assert (second.kind, second.topup_id) == ("topup", extra.id)
    assert (second.delta_cents, second.balance_after_cents) == (649, 1649)
