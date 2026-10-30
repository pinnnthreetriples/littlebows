"""Telegram took a stars payment back (refunded_payment): the dollars it brought go too.

What the balance holds is taken at once, never below zero; the rest becomes the user's debt,
paid off by their next credits. The admins always get the details, with a warning when the
balance did not cover the refund. A redelivered refund changes nothing: the payment row moves
to "refunded" with one conditional UPDATE, exactly once."""

import logging

from aiogram import Bot
from aiogram.types import RefundedPayment
from sqlalchemy.exc import SQLAlchemyError

from shop_bot.config import Settings
from shop_bot.db.models.shop import StarsPayment
from shop_bot.repos.uow import Uow
from shop_bot.services.notify import to_admins, who
from shop_bot.services.pricing import usd

logger = logging.getLogger(__name__)
ATTEMPTS = 3  # the payment may be credited between our read and our UPDATE: read again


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
        report = f"⚠️ {_head(refund)}. База не приняла возврат: спишите баланс вручную."
    if report:
        await to_admins(bot, config, report)


async def _apply(uow: Uow, refund: RefundedPayment) -> str:
    """The admin report; empty when this refund was already applied."""
    for _ in range(ATTEMPTS):
        await uow.rollback()
        payment = await uow.stars_payments.by_charge(refund.telegram_payment_charge_id)
        if payment is None:
            return f"⚠️ {_head(refund)}. Такого платежа нет в базе — проверьте вручную."
        if payment.status == "refunded":
            return ""
        before = payment.status
        if await uow.stars_payments.mark_refunded(payment.id, before):
            report = await _take_back(uow, refund, payment, before)
            await uow.commit()
            return report
    return f"⚠️ {_head(refund)}. Не удалось применить возврат — проверьте вручную."


async def _take_back(uow: Uow, refund: RefundedPayment, payment: StarsPayment, before: str) -> str:
    topup = await uow.topups.get(payment.topup_id) if payment.topup_id else None
    if before != "credited" or topup is None or payment.payer_id is None:
        if before == "new":
            return f"{_head(refund)}. Платёж ещё не был зачислен: баланс не менялся."
        return f"⚠️ {_head(refund)}. Платёж не зачислялся автоматически: проверьте баланс вручную."
    amount = topup.amount_cents
    debt = await uow.users.take_back(
        payment.payer_id, amount, kind="stars_refund", refs={"topup_id": topup.id}
    )
    topup.status = "refunded"
    buyer = await who(uow, payment.payer_id)
    text = f"{_head(refund)}. Покупатель {buyer}: списано {usd(amount - debt)} из {usd(amount)}"
    if debt:
        return f"⚠️ {text}. Баланса не хватило: долг {usd(debt)} спишется с его поступлений."
    return f"↩️ {text}."
