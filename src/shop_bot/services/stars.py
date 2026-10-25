"""Telegram Stars top-ups: the separate stars bot issues the invoice and receives the payment."""

import logging
import re

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.types import LabeledPrice, SuccessfulPayment
from sqlalchemy.exc import SQLAlchemyError

from shop_bot.config import Settings
from shop_bot.db.models.shop import TopUp
from shop_bot.payments.credit import credit
from shop_bot.payments.errors import PaymentError
from shop_bot.repos.uow import Uow
from shop_bot.services.notify import to_admins, topup_credited
from shop_bot.services.pricing import usd

logger = logging.getLogger(__name__)
STARS = "XTR"
PAYLOAD = re.compile(r"topup-(\d{1,18})")
PAID_REPLY = "Оплата получена, баланс пополнен в магазине."


async def open_stars_invoice(bot: Bot, topup: TopUp) -> str:
    """Returns the invoice link; Telegram errors become PaymentError like any provider's."""
    price = LabeledPrice(label=f"Баланс {usd(topup.amount_cents)}", amount=topup.stars or 0)
    try:
        return await bot.create_invoice_link(
            title="Пополнение баланса",
            description=f"Пополнение баланса магазина на {usd(topup.amount_cents)}",
            payload=f"topup-{topup.id}",
            currency=STARS,
            prices=[price],
        )
    except TelegramAPIError as error:
        raise PaymentError(f"Stars invoice failed: {error}") from error


async def find_topup(uow: Uow, payload: str) -> TopUp | None:
    match = PAYLOAD.fullmatch(payload)
    topup = await uow.topups.get(int(match.group(1))) if match else None
    return topup if topup is not None and topup.method == "stars" else None


async def checkout_error(uow: Uow, payload: str, currency: str, total: int) -> str | None:
    """None when the stars bot may take the payment, otherwise the reason shown to the buyer."""
    topup = await find_topup(uow, payload)
    if topup is None:
        return "Счёт не найден. Создайте новый в магазине."
    if topup.status != "pending":
        return "Этот счёт уже оплачен или закрыт. Создайте новый в магазине."
    if currency != STARS or total != topup.stars:
        return "Сумма счёта не совпадает. Создайте новый в магазине."
    return None


async def stars_paid(uow: Uow, bot: Bot, config: Settings, payment: SuccessfulPayment) -> str:
    """Credits a paid stars invoice once; notifies through the shop bot. Returns the stars-bot reply."""
    payload, charge_id = payment.invoice_payload, payment.telegram_payment_charge_id
    topup = await find_topup(uow, payload)
    if topup is not None and (payment.currency != STARS or payment.total_amount != topup.stars):
        # Pre-checkout already compares these; checked again so a mismatch never credits.
        logger.warning("Stars payment %s does not match %r", charge_id, payload)
        await _not_credited(bot, config, payload, charge_id)
        return "Оплата получена, но сумма не совпала со счётом. Менеджер магазина свяжется с вами."
    try:
        done = await credit(uow, topup) if topup is not None else None
    except SQLAlchemyError:
        # Telegram never re-sends the payment: the stars are taken, so the admins must know.
        logger.exception("Stars payment %s for %r failed to credit", charge_id, payload)
        await uow.rollback()
        await _not_credited(bot, config, payload, charge_id)
        return "Оплата получена, но зачислить её не удалось. Менеджер магазина свяжется с вами."
    if topup is not None and done is not None and done.result == "paid":
        topup.stars_charge_id = charge_id
        await uow.commit()
        await topup_credited(bot, config, uow, topup)
        return PAID_REPLY
    if topup is not None and topup.stars_charge_id == charge_id:
        return PAID_REPLY  # Telegram delivered the same payment twice
    logger.warning("Stars payment %s for %r was not credited", charge_id, payload)
    await _not_credited(bot, config, payload, charge_id)
    return "Оплата получена, но счёт уже закрыт. Менеджер магазина свяжется с вами."


async def _not_credited(bot: Bot, config: Settings, payload: str, charge_id: str) -> None:
    await to_admins(
        bot,
        config,
        f"⚠️ Звёзды получены, но не зачислены: счёт {payload}, платёж {charge_id}. "
        "Верните звёзды покупателю или пополните баланс вручную.",
    )
