"""Holding a copy of a premium offer for a buyer who is about to pay.

Nothing is held while an invoice is only open: that would let open invoices buy up the edition. A
Stars buyer holds a copy from the pre-checkout (10 minutes: the payment follows within seconds), a
CryptoBot buyer from the moment the invoice is made (until the invoice ends: a payment inside its
life cannot be refused). The hold is one statement (repos/premium_stock.py), so the last copy goes
to exactly one buyer. A hold that ends unpaid is released by `release_expired`."""

import logging
from datetime import datetime, timedelta

from sqlalchemy.exc import IntegrityError

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.premium import PremiumPurchase
from shop_bot.repos.premium_stock import Claim
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import mark
from shop_bot.services.lifetime import utc_now

logger = logging.getLogger(__name__)
STARS_HOLD = timedelta(minutes=10)
GONE = mark("Это премиум-видео сейчас недоступно.")
SOLD_OUT = mark("Последнюю копию только что купили или оплачивают. Загляните позже.")
PAUSED = mark("Слишком много неоплаченных резервов за сутки. Попробуйте позже.")
HELD_BY_YOU = mark(
    "Копия уже зарезервирована за вами. Оплатите прежний счёт или дождитесь конца резерва."
)
OWNED = mark("Это видео уже у вас: оно в разделе «Мой архив».")


async def lifetime(uow: Uow) -> int:
    """Minutes a CryptoBot invoice of a premium video lives, and so its hold."""
    return max(1, await uow.settings.get_int("premium_hold_minutes"))


async def _paused(uow: Uow, user_id: int, now: datetime) -> bool:
    """A buyer whose holds keep ending unpaid waits a day: a CryptoBot hold costs no money, so it
    could be used to keep copies from buyers who pay."""
    strikes = await uow.settings.get_int("premium_hold_strikes")
    return strikes > 0 and await uow.premium.expired_holds(user_id, now) >= strikes


async def _live_hold(
    uow: Uow, user_id: int, offer_id: int, now: datetime
) -> PremiumPurchase | None:
    """The buyer's copy of the offer that is held and has not expired yet."""
    mine = await uow.premium.copy_of(offer_id, user_id)
    live = mine is not None and mine.status == "held" and (mine.expires_at or now) > now
    return mine if live else None


async def _refusal(
    uow: Uow, user_id: int, offer_id: int, invoice_id: int, now: datetime
) -> str | None:
    """Why the hold was not taken; None when the buyer already holds a live copy for this very
    invoice (a second pre-checkout of it). A live hold is never moved or extended."""
    offer = await uow.premium.get(offer_id)
    if offer is None or offer.status != "on_sale":
        return GONE  # hidden, drafted or marked sold out by the owner
    mine = await _live_hold(uow, user_id, offer_id, now)
    if mine is not None:
        return None if mine.invoice_id == invoice_id else HELD_BY_YOU
    return OWNED if await uow.premium.owns(offer, user_id) else SOLD_OUT


async def reserve(uow: Uow, invoice: Invoice) -> str | None:
    """Holds a copy for the invoice's buyer and commits; None when it is held, otherwise the
    reason it was not (a message to translate). The invoice is reloaded for the caller.

    A copy that is already held for this very invoice stays held whatever the switch or the offer's
    state became meanwhile: switching sales off or hiding the offer never cancels a reservation."""
    user_id, offer_id, invoice_id = invoice.user_id, invoice.item, invoice.id
    now = utc_now()
    mine = await _live_hold(uow, user_id, offer_id, now)
    if mine is not None and mine.invoice_id == invoice_id:
        return None
    expires = now + STARS_HOLD if invoice.method == "stars" else invoice.expires_at
    if not await uow.settings.get_bool("premium_sales", fresh=True):
        return GONE
    if await _paused(uow, user_id, now):
        return PAUSED
    await uow.rollback()  # a fresh transaction whose first statement takes the write lock
    try:
        held = await uow.premium.claim(
            Claim(offer_id, user_id, invoice_id, "held", expires, now, on_sale=True)
        )
    except IntegrityError:
        logger.warning("Premium hold of invoice %s hit a constraint", invoice_id, exc_info=True)
        held = False
    if not held:
        await uow.rollback()
        refusal = await _refusal(uow, user_id, offer_id, invoice_id, now)
        if refusal is None:
            await uow.refresh(invoice)  # the same invoice paid again: its live hold stands as it is
        return refusal
    await uow.premium.close_rivals(user_id, offer_id, invoice_id)
    logger.info("Premium offer %s: copy held for %s by invoice %s", offer_id, user_id, invoice_id)
    await uow.commit()
    await uow.refresh(invoice)
    return None


async def release(uow: Uow, invoice: Invoice) -> None:
    """The invoice's copy goes back (the caller commits)."""
    await uow.premium.give_back(invoice.id)


async def release_expired(uow: Uow) -> int:
    """The background job: the holds that ended unpaid are free copies again."""
    freed = await uow.premium.release_expired(utc_now())
    await uow.commit()
    if freed:
        logger.info("Premium: %s expired holds released", freed)
    return freed
