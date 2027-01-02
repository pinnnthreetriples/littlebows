"""A saved Telegram Stars payment pays its invoice, exactly once.

Everything happens in one transaction that starts with the conditional UPDATE of the payment row
(new -> credited), so a second caller - a redelivered update, the background job, another process -
finds nothing to claim. The invoice is claimed the same way (fulfil.mark_paid), and the
unique index on invoices.stars_charge_id backs both up. No money is ever invented: a payment that
does not match its invoice exactly is left to the admins ("manual"), and the message that tells
them so is saved with it."""

import logging
import re
from dataclasses import dataclass

from sqlalchemy.exc import SQLAlchemyError

from shop_bot import analytics
from shop_bot.config import Settings
from shop_bot.db.models.admin_alerts import AdminAlert
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import StarsPayment
from shop_bot.repos.uow import Uow
from shop_bot.services import admin_alerts
from shop_bot.services.fulfil import mark_paid
from shop_bot.services.notify import who

logger = logging.getLogger(__name__)
STARS = "XTR"
PAYLOAD = re.compile(r"inv-([1-9]\d{0,17})")


@dataclass(frozen=True)
class Settled:
    payment: StarsPayment
    invoice: Invoice | None  # the invoice it paid; None: it matched none, `alert` says why
    alert: AdminAlert | None = None  # saved, to be sent now


def settleable(payment: StarsPayment) -> bool:
    """Stars from a known payer can be matched; anything else is left to the admins."""
    return payment.payer_id is not None and payment.currency == STARS and payment.total_amount > 0


def invoice_id_of(payload: str) -> int | None:
    match = PAYLOAD.fullmatch(payload)
    return int(match.group(1)) if match else None


async def stars_invoice(uow: Uow, payload: str) -> Invoice | None:
    invoice_id = invoice_id_of(payload)
    invoice = await uow.invoices.get(invoice_id) if invoice_id is not None else None
    return invoice if invoice is not None and invoice.method == "stars" else None


def _mismatch(payment: StarsPayment, invoice: Invoice | None) -> str:
    if invoice is None:
        return "счёт не найден"
    if invoice.user_id != payment.payer_id:
        return f"чужой счёт №{invoice.id}"
    if invoice.stars != payment.total_amount:
        return f"счёт №{invoice.id} на {invoice.stars} ⭐ с другой суммой"
    return ""


async def _payer(uow: Uow, row: StarsPayment) -> str:
    if row.payer_id is None:
        return "неизвестен"
    try:
        return await who(uow, row.payer_id)
    except SQLAlchemyError:  # the caller tries the whole transaction again
        raise
    except Exception:  # a bug in the words must not take the payment's own row with it
        logger.exception("Stars payment %s: its payer has no name", row.charge_id)
        return f"id {row.payer_id}"


async def keep_manual_alert(uow: Uow, row: StarsPayment, problem: str = "") -> AdminAlert:
    """Saves the message about a payment nothing was given for, in the transaction that makes it
    "manual"."""
    payer = await _payer(uow, row)
    why = f" ({problem})" if problem else ""
    return await admin_alerts.keep(
        uow,
        f"⚠️ Платёж звёздами не сопоставлен со счётом{why}: {row.total_amount} {row.currency}, "
        f"платёж {row.charge_id}, покупатель {payer}. Товар не выдан: выдайте его вручную "
        "или верните звёзды.",
    )


async def settle(uow: Uow, payment_id: int, *, config: Settings | None = None) -> Settled | None:
    """Pays the invoice of the payment; None when the payment was already taken by someone.

    Raises SQLAlchemyError on a database failure: nothing is committed then, the payment stays
    "new" and the caller retries."""
    await uow.rollback()  # a fresh transaction whose first statement takes the write lock
    if not await uow.stars_payments.claim(payment_id):
        await uow.rollback()
        return None
    payment = await uow.stars_payments.get(payment_id)
    if payment is None:
        await uow.rollback()
        return None
    invoice = await stars_invoice(uow, payment.payload)
    problem = _mismatch(payment, invoice) if settleable(payment) else "платёж не распознан"
    if not problem and invoice is not None:
        claimed = await mark_paid(uow, invoice.id, payment.charge_id, config=config)
        problem = "" if claimed else f"счёт №{invoice.id} уже оплачен другим платежом"
    if problem or invoice is None:
        payment.status = "manual"
        alert = await keep_manual_alert(uow, payment, problem)
        await uow.commit()
        return Settled(payment, None, alert)
    payment.invoice_id = invoice.id
    await uow.commit()
    analytics.invoice_event("invoice_paid", invoice)
    return Settled(payment, invoice)
