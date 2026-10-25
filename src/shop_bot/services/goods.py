"""Bought goods on the buyer's screens: shown in the text when they fit, otherwise sent as a file."""

from aiogram import Bot
from aiogram.types import BufferedInputFile

from shop_bot.db.models.shop import Order
from shop_bot.repos.uow import Uow
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose

IN_FILE = "Товар не помещается в сообщение, поэтому он отправлен отдельным файлом."


async def goods_screen(
    uow: Uow, bot: Bot, order: Order, key: str, head: str, admin: bool
) -> Rendered:
    """The screen `key` with `head` and the goods; Telegram's length limit never cuts them."""
    rendered = await compose(uow, key, tail=f"{head}\n{order.content}", admin=admin)
    if order.content in rendered.text:
        return rendered
    document = BufferedInputFile(order.content.encode(), filename=f"order-{order.id}.txt")
    await bot.send_document(order.user_id, document, caption=f"Заказ №{order.id}")
    return await compose(uow, key, tail=f"{head}\n{IN_FILE}", admin=admin)
