"""Updates of the separate stars bot: it only takes payments for invoices the shop bot issued.

successful_payment is a service message Telegram itself puts into the stars bot's updates; no
user can send one, so the payer is the message's sender, never anything from the payload."""

import logging

from aiogram import Bot, F, Router
from aiogram.exceptions import TelegramAPIError
from aiogram.filters import CommandStart
from aiogram.types import Message, PreCheckoutQuery

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import t
from shop_bot.services.stars import checkout_verdict
from shop_bot.services.stars_bot import StarsBot
from shop_bot.services.stars_paid import stars_paid
from shop_bot.services.stars_pool import rotate
from shop_bot.services.stars_refund import stars_refunded

logger = logging.getLogger(__name__)


async def on_start(message: Message, uow: Uow, shop_bot: Bot) -> None:
    await uow.commit()  # gives the connection back: Telegram may take long to answer
    shop = await shop_bot.me()
    await message.answer(
        t(
            "Это платёжный бот магазина @{shop}. Оплатить покупку звёздами можно "
            "в магазине: выбери товар и нажми «⭐ Оплатить звёздами».",
            shop=shop.username,
        )
    )


async def on_pre_checkout(query: PreCheckoutQuery, uow: Uow) -> None:
    # Telegram waits 10 seconds for this answer, so it only reads the invoice row.
    error = await checkout_verdict(
        uow, query.from_user.id, query.invoice_payload, query.currency, query.total_amount
    )
    try:
        await query.answer(ok=error is None, error_message=t(error) if error else None)
    except TelegramAPIError as failure:
        logger.warning("Pre-checkout answer failed: %s", failure)


async def on_paid(
    message: Message, uow: Uow, config: Settings, shop_bot: Bot, stars: StarsBot | None = None
) -> None:
    payment = message.successful_payment
    if payment is None:
        return
    sender = message.from_user
    payer_id = sender.id if sender is not None and not sender.is_bot else None
    # The buyer hears only from the shop bot (the goods arrive there); this bot stays silent.
    outcome = await stars_paid(uow, shop_bot, config, payment, payer_id)
    logger.info("Stars payment %s: %s", payment.telegram_payment_charge_id, outcome)
    if stars is not None:  # a full bot hands over to the next one of the pool
        await uow.commit()  # no connection waits while another payment's hand-over asks Telegram
        await rotate(uow, stars, shop_bot, config)


async def on_refunded(message: Message, uow: Uow, config: Settings, shop_bot: Bot) -> None:
    # Also a service message from Telegram itself: the charge id names the payment.
    refund = message.refunded_payment
    if refund is not None:
        await stars_refunded(uow, shop_bot, config, refund)
        logger.info("Stars refund %s handled", refund.telegram_payment_charge_id)


def build_stars_router() -> Router:
    router = Router(name="stars")
    router.message.register(on_start, CommandStart())
    router.pre_checkout_query.register(on_pre_checkout)
    router.message.register(on_paid, F.successful_payment)
    router.message.register(on_refunded, F.refunded_payment)
    return router
