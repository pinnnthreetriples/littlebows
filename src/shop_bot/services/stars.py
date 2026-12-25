"""Telegram Stars payments: the separate stars bot issues the invoice and checks it before payment.

What happens once the stars are paid lives in services/stars_paid.py."""

import asyncio
import logging
from contextlib import suppress
from datetime import timedelta

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.types import LabeledPrice
from sqlalchemy.exc import SQLAlchemyError

from shop_bot.db.models.invoices import Invoice
from shop_bot.payments.errors import PaymentError
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import mark
from shop_bot.services.lifetime import time_left, utc_now
from shop_bot.services.payables import Payable
from shop_bot.services.promo import refusal
from shop_bot.services.purchases import KINDS
from shop_bot.services.stars_settle import STARS, stars_invoice

logger = logging.getLogger(__name__)
# Telegram waits 10 seconds for the pre-checkout answer: a slow database is refused well before.
CHECKOUT_SECONDS = 5.0
TITLE_MAX = 32  # Telegram's limit for an invoice title
CHECK_FAILED = mark("Не удалось проверить счёт. Попробуй ещё раз через минуту.")
DISABLED = mark("Оплата звёздами временно недоступна.")
EXPIRED = mark("Срок счёта истёк. Создай новый в магазине.")


async def open_stars_invoice(bot: Bot, invoice: Invoice, payable: Payable) -> str:
    """Returns the invoice link; Telegram errors become PaymentError like any provider's."""
    title = payable.title[:TITLE_MAX]
    try:
        return await bot.create_invoice_link(
            title=title,
            description=payable.description[:255],
            payload=f"inv-{invoice.id}",
            currency=STARS,
            prices=[LabeledPrice(label=title, amount=invoice.stars)],
        )
    except TelegramAPIError as error:
        raise PaymentError(f"Stars invoice failed: {error}") from error


async def checkout_error(
    uow: Uow, payer_id: int, payload: str, currency: str, total: int
) -> str | None:
    """None when the stars bot may take the payment, otherwise the reason shown to the buyer.

    Only the payer's own pending, unexpired invoice for its exact stars passes, while Stars are
    on. A payment that slips past anyway (a race with a cancel, a second tab) is still settled by
    stars_paid."""
    if not await uow.settings.get_bool("stars_enabled"):
        return DISABLED
    invoice = await stars_invoice(uow, payload)
    if invoice is None or invoice.user_id != payer_id:
        return mark("Счёт не найден. Создай новый в магазине.")
    if invoice.status != "pending":
        return mark("Этот счёт уже оплачен или закрыт. Создай новый в магазине.")
    if time_left(invoice, await uow.settings.get_int("invoice_minutes")) <= timedelta(0):
        return EXPIRED
    if currency != STARS or total != invoice.stars:
        return mark("Сумма счёта не совпадает. Создай новый в магазине.")
    if invoice.promo_code:  # the code may have run out or been switched off since the invoice
        promo = await uow.promos.by_code(invoice.promo_code)
        why = await refusal(uow, promo, payer_id, invoice.kind, utc_now())
        if why is not None:
            return why
    kind = KINDS.get(invoice.kind)
    # Goods that run out are held for the payer here: it is the last moment the payment can be
    # refused, and the answer to Telegram tells whether the stars are taken.
    return await kind.reserve(uow, invoice) if kind is not None and kind.reserve else None


async def checkout_verdict(
    uow: Uow, payer_id: int, payload: str, currency: str, total: int
) -> str | None:
    """checkout_error that never raises and never runs past Telegram's deadline."""
    try:
        async with asyncio.timeout(CHECKOUT_SECONDS):
            error = await checkout_error(uow, payer_id, payload, currency, total)
            await uow.commit()  # gives the connection back before the answer to Telegram
            return error
    except (SQLAlchemyError, TimeoutError):
        logger.warning("Stars pre-checkout could not be checked", exc_info=True)
        with suppress(SQLAlchemyError):
            await uow.rollback()
        return CHECK_FAILED
