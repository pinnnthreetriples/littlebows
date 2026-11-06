"""Telegram Stars top-ups: the separate stars bot issues the invoice and checks it before payment.

What happens once the stars are paid lives in services/stars_paid.py."""

import asyncio
import logging
from contextlib import suppress
from datetime import timedelta

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.types import LabeledPrice
from sqlalchemy.exc import SQLAlchemyError

from shop_bot.db.models.shop import TopUp
from shop_bot.payments.errors import PaymentError
from shop_bot.payments.stars_credit import STARS, star_price, stars_topup
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import mark, t
from shop_bot.services.lifetime import time_left
from shop_bot.services.pricing import stars_for, usd

logger = logging.getLogger(__name__)
# Telegram waits 10 seconds for the pre-checkout answer: a slow database is refused well before.
CHECKOUT_SECONDS = 5.0
CHECK_FAILED = mark("Не удалось проверить счёт. Попробуйте ещё раз через минуту.")
DISABLED = mark("Пополнение звёздами временно недоступно.")
EXPIRED = mark("Срок счёта истёк. Создайте новый в магазине.")
REPRICED = mark("Цена звезды изменилась. Создайте новый счёт в магазине.")


async def open_stars_invoice(bot: Bot, topup: TopUp) -> str:
    """Returns the invoice link; Telegram errors become PaymentError like any provider's."""
    price = LabeledPrice(
        label=t("Баланс {amount}", amount=usd(topup.amount_cents)), amount=topup.stars or 0
    )
    title = t("Пополнение баланса")
    description = t("Пополнение баланса магазина на {amount}", amount=usd(topup.amount_cents))
    if topup.videos:
        title = t("Видео: {count}", count=topup.videos)
        description = t("{count} видео из архива магазина", count=topup.videos)
    try:
        return await bot.create_invoice_link(
            title=title,
            description=description,
            payload=f"topup-{topup.id}",
            currency=STARS,
            prices=[price],
        )
    except TelegramAPIError as error:
        raise PaymentError(f"Stars invoice failed: {error}") from error


async def checkout_error(
    uow: Uow, payer_id: int, payload: str, currency: str, total: int
) -> str | None:
    """None when the stars bot may take the payment, otherwise the reason shown to the buyer.

    Only the payer's own pending, unexpired invoice for its exact stars passes, while Stars are
    on and only if those stars still cover the amount at today's price. A payment that slips
    past anyway (a race with a cancel, a second tab) is still credited by stars_paid."""
    if not await uow.settings.get_bool("stars_enabled"):
        return DISABLED
    topup = await stars_topup(uow, payload)
    if topup is None or topup.user_id != payer_id:
        return mark("Счёт не найден. Создайте новый в магазине.")
    if topup.status != "pending":
        return mark("Этот счёт уже оплачен или закрыт. Создайте новый в магазине.")
    if time_left(topup, await uow.settings.get_int("invoice_minutes")) <= timedelta(0):
        return EXPIRED
    if currency != STARS or total != topup.stars:
        return mark("Сумма счёта не совпадает. Создайте новый в магазине.")
    if total < stars_for(topup.amount_cents, await star_price(uow)):
        return REPRICED
    return None


async def checkout_verdict(
    uow: Uow, payer_id: int, payload: str, currency: str, total: int
) -> str | None:
    """checkout_error that never raises and never runs past Telegram's deadline."""
    try:
        async with asyncio.timeout(CHECKOUT_SECONDS):
            return await checkout_error(uow, payer_id, payload, currency, total)
    except (SQLAlchemyError, TimeoutError):
        logger.warning("Stars pre-checkout could not be checked", exc_info=True)
        with suppress(SQLAlchemyError):
            await uow.rollback()
        return CHECK_FAILED
