"""Bought goods on the buyer's screens: shown in the text when they fit, otherwise sent as a file."""

from aiogram import Bot
from aiogram.types import BufferedInputFile

from shop_bot.db.models.shop import Order
from shop_bot.repos.uow import Uow
from shop_bot.services.entities import utf16_len
from shop_bot.services.i18n import mark, t
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose
from shop_bot.services.stock_fields import render_unit

IN_FILE = mark("Товар не помещается в сообщение, поэтому он отправлен отдельным файлом.")
FILE_BELOW = mark("Файл — в сообщении ниже ⬇️")


async def _send_product_file(uow: Uow, bot: Bot, order: Order) -> bool:
    """A file product's document goes to the buyer on every opening of the order: the current
    file, so an updated version reaches earlier buyers too."""
    product = await uow.catalog.product(order.product_id) if order.product_id else None
    if product is None or product.delivery != "file" or not product.file_id:
        return False
    await bot.send_document(order.user_id, product.file_id, caption=t("Заказ №{id}", id=order.id))
    return True


async def goods_screen(
    uow: Uow, bot: Bot, order: Order, key: str, head: str, admin: bool
) -> Rendered:
    """The screen `key` with `head` and the goods; Telegram's length limit never cuts them."""
    if await _send_product_file(uow, bot, order):
        tail = f"{head}\n{order.content}\n\n{t(FILE_BELOW)}"
        return await compose(uow, key, tail=tail, admin=admin)
    # One purchase is one unit; without a template the content is shown as it is.
    text, entities = order.content, []
    if order.stock_fields:
        text, entities = render_unit(1, order.stock_fields, order.content)
    shift = utf16_len(f"{head}\n")
    moved = [e.model_copy(update={"offset": e.offset + shift}) for e in entities]
    rendered = await compose(uow, key, tail=f"{head}\n{text}", tail_entities=moved, admin=admin)
    if text in rendered.text:
        return rendered
    document = BufferedInputFile(order.content.encode(), filename=f"order-{order.id}.txt")
    await bot.send_document(order.user_id, document, caption=t("Заказ №{id}", id=order.id))
    return await compose(uow, key, tail=f"{head}\n{t(IN_FILE)}", admin=admin)
