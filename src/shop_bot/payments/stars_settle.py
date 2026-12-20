"""A saved Telegram Stars payment pays its invoice, exactly once.

Everything happens in one transaction that starts with the conditional UPDATE of the payment row
(new -> credited), so a second caller - a redelivered update, the background job, another process -
finds nothing to claim. The invoice is claimed the same way (a payable status -> paid), and the
unique index on invoices.stars_charge_id backs both up. No money is ever invented: a payment that
does not match its invoice exactly is left to the admins ("manual")."""

import re
from dataclasses import dataclass

from shop_bot import analytics
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import StarsPayment
from shop_bot.repos.invoices import PAYABLE
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from shop_bot.services.promo import consume

STARS = "XTR"
PAYLOAD = re.compile(r"inv-([1-9]\d{0,17})")


@dataclass(frozen=True)
class Settled:
    payment: StarsPayment
    invoice: Invoice | None  # the invoice it paid; None: it matched none, `problem` says why
    problem: str = ""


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


async def settle(uow: Uow, payment_id: int) -> Settled | None:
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
        claimed = await uow.invoices.claim(
            invoice.id,
            PAYABLE,
            status="paid",
            paid_at=utc_now(),
            stars_charge_id=payment.charge_id,
        )
        problem = "" if claimed else f"счёт №{invoice.id} уже оплачен другим платежом"
        if claimed:
            await consume(uow, invoice, utc_now())  # the promo code is used by a paid purchase only
    if problem or invoice is None:
        payment.status = "manual"
        await uow.commit()
        return Settled(payment, None, problem)
    payment.invoice_id = invoice.id
    await uow.commit()
    analytics.invoice_event("invoice_paid", invoice)
    return Settled(payment, invoice)
