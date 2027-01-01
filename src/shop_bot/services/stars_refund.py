"""Telegram took a stars payment back (refunded_payment).

The admins always get the details: the report is saved in the transaction that takes the goods
back (services/admin_alerts.py). An invoice that was paid but not given yet is closed, so its
goods are never handed out for stars that are gone; goods already given cannot be taken back, and
the report says so. A redelivered refund changes nothing: the payment row moves to "refunded"
with one conditional UPDATE, exactly once. The same transaction stops the player's withdrawals that wait
(«Отправил» no longer works for them), so a press in that very second is either refused or already
seen by the report. A refund that comes before its payment is saved as a
row that is "refunded" already, so the payment finds it (stars_paid.save) and credits nothing."""

import logging
from functools import partial

from aiogram import Bot
from aiogram.types import RefundedPayment
from sqlalchemy.exc import IntegrityError

from shop_bot.config import Settings
from shop_bot.db.models.admin_alerts import AdminAlert
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import StarsPayment
from shop_bot.repos.uow import Uow
from shop_bot.services import admin_alerts, admins
from shop_bot.services.lifetime import utc_now
from shop_bot.services.notify import who
from shop_bot.services.purchases import KINDS
from shop_bot.services.staff.accounting import record_invoice_refund
from shop_bot.services.stars_paid import RETRY_DELAYS, retrying

logger = logging.getLogger(__name__)
ATTEMPTS = 3  # the payment may be settled between our read and our UPDATE: read again


def _head(refund: RefundedPayment) -> str:
    return (
        f"Telegram вернул покупателю {refund.total_amount} {refund.currency}, "
        f"платёж {refund.telegram_payment_charge_id}, счёт {refund.invoice_payload}"
    )


async def stars_refunded(uow: Uow, bot: Bot, config: Settings, refund: RefundedPayment) -> None:
    """A refund the database refuses is tried again; one it never takes is applied by the daily
    check (services/payments_check.py), and the admins are told of it now."""
    ok, alert = await retrying(uow, partial(_apply, uow, config, refund), RETRY_DELAYS)
    if not ok:
        logger.error("Stars refund %s not applied", refund.telegram_payment_charge_id)
        report = (
            f"⚠️ {_head(refund)}. База не приняла возврат: бот применит его при утренней сверке, "
            "а пока проверьте заказ вручную."
        )
        await admin_alerts.tell(uow, bot, config, report)
        return
    if alert is not None:
        await admin_alerts.send(uow, bot, config, alert)


async def _apply(uow: Uow, config: Settings, refund: RefundedPayment) -> AdminAlert | None:
    """The admin report, committed with what it tells of; None when this refund was already
    applied."""
    for _ in range(ATTEMPTS):
        await uow.rollback()
        payment = await uow.stars_payments.by_charge(refund.telegram_payment_charge_id)
        if payment is None:
            alert = await _remember(uow, refund)
            if alert is None:
                continue
            return alert
        if payment.status == "refunded":
            return None
        invoice = await uow.invoices.get(payment.invoice_id) if payment.invoice_id else None
        spent = await uow.gifts.spent(invoice.user_id) if invoice else 0
        if await uow.stars_payments.mark_refunded(payment.id, payment.status):
            report = await _close_invoice(uow, config, refund, invoice)
            if invoice is not None:  # the plays on its tries are paid for no more
                fell = spent - await uow.gifts.spent(invoice.user_id)
                await uow.reels.spins.give_back(invoice.user_id, fell)
                await record_invoice_refund(uow, invoice.id, note="возврат Stars")
            player = payment.payer_id if invoice is None else invoice.user_id
            if player is not None:
                report += await _stop_payouts(uow, player)
            alert = await admin_alerts.keep(uow, report)
            await uow.commit()
            return alert
    await uow.rollback()  # what the last try left
    report = f"⚠️ {_head(refund)}. Не удалось применить возврат — проверьте вручную."
    alert = await admin_alerts.keep(uow, report)
    await uow.commit()
    return alert


async def _remember(uow: Uow, refund: RefundedPayment) -> AdminAlert | None:
    """Saves the refund of a payment not seen yet; None when the payment was saved meanwhile."""
    row = StarsPayment(
        charge_id=refund.telegram_payment_charge_id,
        payload=refund.invoice_payload,
        currency=refund.currency,
        total_amount=refund.total_amount,
        status="refunded",
    )
    try:
        await uow.stars_payments.add(row)
        alert = await admin_alerts.keep(
            uow,
            f"⚠️ {_head(refund)}. Такого платежа нет в базе — проверьте вручную. "
            "Если он ещё придёт, бот его не зачислит.",
        )
        await uow.commit()
    except IntegrityError:
        return None
    return alert


async def _stop_payouts(uow: Uow, user_id: int) -> str:
    """Stops the player's withdrawals that the owner may be about to pay by hand; what the report
    says of them, and of the stars that are gone already."""
    await uow.payout_lists.hold(user_id, utc_now())
    pending = await uow.payout_lists.pending(user_id)
    sent = await uow.payout_lists.sent_total(user_id)
    waits = f"\n⛔ У игрока ждёт вывод ⭐ {pending}: не отправляйте, бот его остановил."
    gone = f"\n💸 Уже отправлено этому игроку: ⭐ {sent}."
    return f"{waits if pending else ''}{gone if sent else ''}"


async def _clawback_delivered(
    uow: Uow, config: Settings, refund: RefundedPayment, invoice: Invoice, buyer: str
) -> str:
    """Takes back credited game stars or bought tries; bans a non-admin if some were spent."""
    await uow.video_starter.lock(invoice.user_id)
    if invoice.kind == "game_stars":
        taken, shortfall = await uow.wallet.clawback(invoice.user_id, invoice.item, invoice.id)
        unit = "звёзд"
    else:
        taken, shortfall = await uow.users.clawback_tries(invoice.user_id, invoice.item, invoice.id)
        unit = "попыток"
    if shortfall <= 0:
        return (
            f"↩️ {_head(refund)}. Счёт №{invoice.id} ({invoice.kind}), покупатель {buyer}: "
            f"списано {taken} {unit}."
        )
    banned = not await admins.is_admin(uow, config, invoice.user_id)
    if banned:
        await uow.users.set_banned(invoice.user_id, True)
    note = "Аккаунт заблокирован." if banned else "Аккаунт админа не заблокирован."
    return (
        f"⚠️ {_head(refund)}. Счёт №{invoice.id} ({invoice.kind}), покупатель {buyer}: "
        f"списано {taken} {unit}, уже потрачено {shortfall} {unit}. {note}"
    )


async def _close_invoice(
    uow: Uow, config: Settings, refund: RefundedPayment, invoice: Invoice | None
) -> str:
    if invoice is None:
        return f"{_head(refund)}. Платёж не был привязан к счёту: товар не выдавался."
    buyer = await who(uow, invoice.user_id)
    if await uow.invoices.claim(invoice.id, ("paid", "delivering"), status="refunded"):
        if invoice.order_id:
            await uow.deliveries.cancel(invoice.order_id)
        await uow.promos.release(
            invoice.id, utc_now()
        )  # a refunded purchase does not use up a promo code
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
    if invoice.kind in ("game_stars", "game_tries") and invoice.status == "delivered":
        return await _clawback_delivered(uow, config, refund, invoice, buyer)
    return (
        f"⚠️ {_head(refund)}. Счёт №{invoice.id} уже выдан покупателю {buyer} "
        f"({invoice.status}): товар забрать нельзя."
    )
