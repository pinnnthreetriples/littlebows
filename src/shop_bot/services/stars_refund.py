"""Telegram took a stars payment back (refunded_payment).

The admins always get the details. An invoice that was paid but not given yet is closed, so its
goods are never handed out for stars that are gone; goods already given cannot be taken back, and
the report says so. A redelivered refund changes nothing: the payment row moves to "refunded"
with one conditional UPDATE, exactly once."""

import logging

from aiogram import Bot
from aiogram.types import RefundedPayment
from sqlalchemy.exc import SQLAlchemyError

from shop_bot.config import Settings
from shop_bot.db.models.shop import StarsPayment
from shop_bot.repos.uow import Uow
from shop_bot.services.notify import to_admins, who
from shop_bot.services.purchases import KINDS

logger = logging.getLogger(__name__)
ATTEMPTS = 3  # the payment may be settled between our read and our UPDATE: read again


def _head(refund: RefundedPayment) -> str:
    return (
        f"Telegram вернул покупателю {refund.total_amount} {refund.currency}, "
        f"платёж {refund.telegram_payment_charge_id}, счёт {refund.invoice_payload}"
    )


async def stars_refunded(uow: Uow, bot: Bot, config: Settings, refund: RefundedPayment) -> None:
    try:
        report = await _apply(uow, refund)
    except SQLAlchemyError:
        logger.exception("Stars refund %s not applied", refund.telegram_payment_charge_id)
        await uow.rollback()
        report = f"⚠️ {_head(refund)}. База не приняла возврат: проверьте заказ вручную."
    if report:
        await to_admins(uow, bot, config, report)


async def _apply(uow: Uow, refund: RefundedPayment) -> str:
    """The admin report; empty when this refund was already applied."""
    for _ in range(ATTEMPTS):
        await uow.rollback()
        payment = await uow.stars_payments.by_charge(refund.telegram_payment_charge_id)
        if payment is None:
            return f"⚠️ {_head(refund)}. Такого платежа нет в базе — проверьте вручную."
        if payment.status == "refunded":
            return ""
        if await uow.stars_payments.mark_refunded(payment.id, payment.status):
            report = await _close_invoice(uow, refund, payment)
            await uow.commit()
            return report
    return f"⚠️ {_head(refund)}. Не удалось применить возврат — проверьте вручную."


async def _close_invoice(uow: Uow, refund: RefundedPayment, payment: StarsPayment) -> str:
    invoice = await uow.invoices.get(payment.invoice_id) if payment.invoice_id else None
    if invoice is None:
        return f"{_head(refund)}. Платёж не был привязан к счёту: товар не выдавался."
    buyer = await who(uow, invoice.user_id)
    if await uow.invoices.claim(invoice.id, ("paid", "delivering"), status="refunded"):
        if invoice.order_id:
            await uow.deliveries.cancel(invoice.order_id)
        await uow.promos.release(invoice.id)  # a refunded purchase does not use up a promo code
        release = KINDS[invoice.kind].release
        if release is not None:
            await release(uow, invoice)  # a limited copy goes back to its edition
        outcome = "оставшаяся выдача остановлена" if invoice.order_id else "товар не выдан"
        return f"↩️ {_head(refund)}. Счёт №{invoice.id} закрыт, покупатель {buyer}: {outcome}."
    if invoice.kind == "premium" and await uow.premium.settle_owed(invoice.id):
        return (
            f"↩️ {_head(refund)}. Счёт №{invoice.id}, покупатель {buyer}: копия не выдавалась, "
            "возврат закрыт, напоминания остановлены."
        )
    return (
        f"⚠️ {_head(refund)}. Счёт №{invoice.id} уже выдан покупателю {buyer} "
        f"({invoice.status}): товар забрать нельзя."
    )
