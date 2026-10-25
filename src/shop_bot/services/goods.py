"""Bought goods on the buyer's screens: shown in the text when they fit, otherwise sent as a file."""

from aiogram import Bot
from aiogram.types import BufferedInputFile

from shop_bot.db.models.shop import Order
from shop_bot.repos.uow import Uow
from shop_bot.services.entities import utf16_len
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose
from shop_bot.services.stock_fields import render_unit

IN_FILE = "Товар не помещается в сообщение, поэтому он отправлен отдельным файлом."


async def goods_screen(
    uow: Uow, bot: Bot, order: Order, key: str, head: str, admin: bool
) -> Rendered:
    """The screen `key` with `head` and the goods; Telegram's length limit never cuts them."""
    # One purchase is one unit; without a template the content is shown as it is.
    text, entities = (
        render_unit(1, order.stock_fields, order.content)
        if order.stock_fields
        else (
            order.content,
            [],
        )
    )
    shift = utf16_len(f"{head}\n")
    moved = [e.model_copy(update={"offset": e.offset + shift}) for e in entities]
    rendered = await compose(uow, key, tail=f"{head}\n{text}", tail_entities=moved, admin=admin)
    if text in rendered.text:
        return rendered
    document = BufferedInputFile(order.content.encode(), filename=f"order-{order.id}.txt")
    await bot.send_document(order.user_id, document, caption=f"Заказ №{order.id}")
    return await compose(uow, key, tail=f"{head}\n{IN_FILE}", admin=admin)
