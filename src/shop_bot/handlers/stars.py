"""Updates of the separate stars bot: it only takes payments for invoices the shop bot issued."""

from aiogram import Bot, F, Router
from aiogram.filters import CommandStart
from aiogram.types import Message, PreCheckoutQuery

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services.stars import checkout_error, stars_paid


async def on_start(message: Message, shop_bot: Bot) -> None:
    shop = await shop_bot.me()
    await message.answer(
        f"Это платёжный бот магазина @{shop.username}. Пополнить баланс звёздами можно "
        f"в магазине: «👤 Профиль» → «💳 Пополнить баланс» → «⭐ Звёзды»."
    )


async def on_pre_checkout(query: PreCheckoutQuery, uow: Uow) -> None:
    # Telegram waits 10 seconds for this answer, so it only reads the top-up row.
    error = await checkout_error(uow, query.invoice_payload, query.currency, query.total_amount)
    await query.answer(ok=error is None, error_message=error)


async def on_paid(message: Message, uow: Uow, config: Settings, shop_bot: Bot) -> None:
    payment = message.successful_payment
    if payment is None:
        return
    reply = await stars_paid(uow, shop_bot, config, payment)
    await message.answer(reply)


def build_stars_router() -> Router:
    router = Router(name="stars")
    router.message.register(on_start, CommandStart())
    router.pre_checkout_query.register(on_pre_checkout)
    router.message.register(on_paid, F.successful_payment)
    return router
