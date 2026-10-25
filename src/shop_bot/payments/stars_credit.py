"""A saved Telegram Stars payment becomes US dollars on the payer's balance, exactly once.

Kept apart from credit.py on purpose: this is the only place a stars payment moves a balance.
Everything happens in one transaction that starts with the conditional UPDATE of the payment
row (new -> credited), so a second caller - a redelivered update, the background job, another
process - finds nothing to claim. The unique index on topups.stars_charge_id backs it up.
"""

import re
from dataclasses import dataclass
from fractions import Fraction

from shop_bot.db.models.shop import StarsPayment, TopUp
from shop_bot.payments.credit import PAYABLE
from shop_bot.repos.settings import DEFAULTS
from shop_bot.repos.uow import Uow
from shop_bot.services.pricing import stars_value, usd

STARS = "XTR"
PAYLOAD = re.compile(r"topup-([1-9]\d{0,17})")


@dataclass(frozen=True)
class Settled:
    topup: TopUp  # the row whose amount_cents went on the balance
    note: str = ""  # why it is not the invoice as issued; empty on the normal path


def creditable(payment: StarsPayment) -> bool:
    """Stars from a known payer can be converted; anything else is left to the admins."""
    return payment.payer_id is not None and payment.currency == STARS and payment.total_amount > 0


def topup_id_of(payload: str) -> int | None:
    match = PAYLOAD.fullmatch(payload)
    return int(match.group(1)) if match else None


async def stars_topup(uow: Uow, payload: str) -> TopUp | None:
    topup_id = topup_id_of(payload)
    topup = await uow.topups.get(topup_id) if topup_id is not None else None
    return topup if topup is not None and topup.method == "stars" else None


async def settle(uow: Uow, payment_id: int) -> Settled | None:
    """Credits the payment; None when it is already credited (or not auto-creditable).

    Raises SQLAlchemyError on a database failure: nothing is committed then, the payment stays
    "new" and the caller retries."""
    await uow.rollback()  # a fresh transaction whose first statement takes the write lock
    if not await uow.stars_payments.claim(payment_id):
        await uow.rollback()
        return None
    payment = await uow.stars_payments.get(payment_id)
    if payment is None or payment.payer_id is None or not creditable(payment):
        if payment is not None:
            payment.status = "manual"
        await uow.commit()
        return None
    known = await uow.topups.by_charge(payment.charge_id)
    if known is not None:  # credited before this table existed: link it, add nothing
        payment.topup_id = known.id
        await uow.commit()
        return None
    if await uow.users.get(payment.payer_id) is None:
        await uow.users.touch(payment.payer_id, None, "", None)
    topup = await stars_topup(uow, payment.payload)
    settled = await _as_invoiced(uow, payment, topup) or await _by_stars(uow, payment, topup)
    await uow.users.add_balance(
        payment.payer_id, settled.topup.amount_cents, kind="topup", topup_id=settled.topup.id
    )
    payment.topup_id = settled.topup.id
    await uow.commit()
    return settled


async def _as_invoiced(uow: Uow, payment: StarsPayment, topup: TopUp | None) -> Settled | None:
    """The normal path: the payer's own open invoice, paid with exactly its stars."""
    if topup is None or topup.user_id != payment.payer_id or topup.stars != payment.total_amount:
        return None
    claimed = await uow.topups.claim(
        topup.id, PAYABLE, status="paid", stars_charge_id=payment.charge_id
    )
    await uow.refresh(topup)  # the status for the admin note, or the credited values
    if not claimed:
        return None
    return Settled(topup)


async def _by_stars(uow: Uow, payment: StarsPayment, topup: TopUp | None) -> Settled:
    """Money arrived for something else: a new paid top-up for the payer, worth the stars.

    The invoice's own rate and the current star price are both applied and the lower one wins,
    rounded down: neither an old invoice nor a price change can buy more dollars."""
    price = await _star_price(uow)
    cents = stars_value(payment.total_amount, price)
    rate = f"${price} за звезду"
    if topup is not None and topup.stars:
        by_invoice = topup.amount_cents * payment.total_amount // topup.stars
        if by_invoice <= cents:
            cents = by_invoice
            rate = f"счёта №{topup.id}: {usd(topup.amount_cents)} за {topup.stars} ⭐"
    extra = TopUp(
        user_id=payment.payer_id,
        method="stars",
        amount_cents=cents,
        status="paid",
        stars=payment.total_amount,
        stars_charge_id=payment.charge_id,
    )
    await uow.topups.add(extra)
    note = f"⚠️ Зачислено по {_reason(payment, topup)}: {payment.total_amount} ⭐ по курсу {rate}"
    return Settled(extra, note)


def _reason(payment: StarsPayment, topup: TopUp | None) -> str:
    if topup is None:
        return "неизвестному счёту"
    if topup.user_id != payment.payer_id:
        return f"чужому счёту №{topup.id}"
    if topup.stars != payment.total_amount:
        return f"счёту №{topup.id} на {topup.stars} ⭐ с другой суммой"
    return f"закрытому счёту №{topup.id} ({topup.status})"


async def _star_price(uow: Uow) -> str:
    """The admin's star price; an unusable stored value falls back to the default."""
    raw = await uow.settings.get("star_price_usd")
    try:
        valid = Fraction(raw) > 0
    except (ValueError, ZeroDivisionError):
        valid = False
    return raw if valid else DEFAULTS["star_price_usd"]
