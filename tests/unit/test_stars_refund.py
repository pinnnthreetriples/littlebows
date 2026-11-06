"""Telegram took stars back: goods not given yet are never given, given ones are reported."""

from aiogram.types import RefundedPayment
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services import fulfil
from shop_bot.services.stars_paid import stars_paid
from shop_bot.services.stars_refund import stars_refunded
from tests.handlers.harness import ADMIN_ID
from tests.unit.stars_fakes import (
    CONFIG,
    OWNER,
    archive,
    invoice,
    orders,
    payment,
    recording_bot,
    row,
    saved,
    sent,
)


def _refund(payload: str, charge: str, total: int = 160) -> RefundedPayment:
    return RefundedPayment(
        currency="XTR",
        total_amount=total,
        invoice_payload=payload,
        telegram_payment_charge_id=charge,
    )


async def _refunded(maker: async_sessionmaker, payload: str, charge: str) -> list[str]:
    bot = recording_bot()
    async with maker() as session:
        await stars_refunded(Uow(session), bot, CONFIG, _refund(payload, charge))
    return sent(bot, ADMIN_ID)


async def _paid(maker: async_sessionmaker, invoice_id: int, charge: str) -> None:
    async with maker() as session:
        await stars_paid(
            Uow(session), recording_bot(), CONFIG, payment(f"inv-{invoice_id}", charge), OWNER
        )


async def test_a_refund_after_delivery_is_reported_once(sessionmaker: async_sessionmaker) -> None:
    await archive(sessionmaker)
    invoice_id = await invoice(sessionmaker)
    await _paid(sessionmaker, invoice_id, "ch-1")
    first = await _refunded(sessionmaker, f"inv-{invoice_id}", "ch-1")
    again = await _refunded(sessionmaker, f"inv-{invoice_id}", "ch-1")
    assert len(first) == 1 and "уже выдан" in first[0] and "ch-1" in first[0] and again == []
    assert (await row(sessionmaker, invoice_id)).status == "delivered"
    record = await saved(sessionmaker, "ch-1")
    assert record is not None and record.status == "refunded"


async def test_a_refund_before_delivery_closes_the_invoice(
    sessionmaker: async_sessionmaker,
) -> None:
    invoice_id = await invoice(sessionmaker)  # the archive is empty: paid, not given
    await _paid(sessionmaker, invoice_id, "ch-1")
    assert (await row(sessionmaker, invoice_id)).status == "paid"
    report = await _refunded(sessionmaker, f"inv-{invoice_id}", "ch-1")
    assert len(report) == 1 and "не выдан" in report[0]
    assert (await row(sessionmaker, invoice_id)).status == "refunded"
    await archive(sessionmaker)
    bot = recording_bot()
    async with sessionmaker() as session:
        await fulfil.deliver_paid(Uow(session), bot, CONFIG)
    assert await orders(sessionmaker, OWNER) == []


async def test_a_refund_of_an_unknown_payment_alerts_the_admins(
    sessionmaker: async_sessionmaker,
) -> None:
    report = await _refunded(sessionmaker, "inv-1", "ch-404")
    assert len(report) == 1 and "ch-404" in report[0] and "нет в базе" in report[0]
