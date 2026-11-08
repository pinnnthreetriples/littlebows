"""Bought videos on the buyer's screens: shown in the text when they fit, otherwise sent as a file."""

import logging

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.types import BufferedInputFile

from shop_bot.db.models.shop import Order
from shop_bot.repos.uow import Uow
from shop_bot.services.channel_posts import parse_post
from shop_bot.services.i18n import mark, t
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose

logger = logging.getLogger(__name__)

IN_FILE = mark("Товар не помещается в сообщение, поэтому он отправлен отдельным файлом.")
IN_CHAT = mark("Видео уже в чате с ботом")

_delivered_orders: set[int] = set()


async def send_order_posts(bot: Bot, order: Order) -> None:
    """Copies the order's channel posts directly to the buyer's chat."""
    if order.id in _delivered_orders:
        return
    _delivered_orders.add(order.id)
    lines = [line.strip() for line in order.content.splitlines() if line.strip()]
    for line in lines:
        parsed = parse_post(line)
        if parsed is not None:
            chat_id, message_id = parsed
            try:
                await bot.copy_message(
                    chat_id=order.user_id,
                    from_chat_id=chat_id,
                    message_id=message_id,
                    protect_content=True,
                )
            except TelegramAPIError as error:
                logger.warning(
                    "Order %s: could not copy post %s from %s to %s: %s",
                    order.id,
                    message_id,
                    chat_id,
                    order.user_id,
                    error,
                )


async def goods_screen(
    uow: Uow, bot: Bot, order: Order, key: str, head: str, admin: bool
) -> Rendered:
    """The screen `key` with `head` and the goods; Telegram's length limit never cuts them."""
    lines = [line.strip() for line in order.content.splitlines() if line.strip()]
    posts = [parse_post(line) for line in lines]
    has_posts = any(p is not None for p in posts)
    external_links = [line for line, p in zip(lines, posts, strict=True) if p is None]

    if not admin and has_posts:
        await send_order_posts(bot, order)

    if has_posts and not external_links:
        note = f"👇 {t(IN_CHAT)}"
        tail = f"{head}\n\n{note}"
        return await compose(uow, key, tail=tail, admin=admin)

    if has_posts and external_links:
        note = f"👇 {t(IN_CHAT)}"
        ext_text = "\n".join(external_links)
        tail = f"{head}\n\n{ext_text}\n\n{note}"
        return await compose(uow, key, tail=tail, admin=admin)

    rendered = await compose(uow, key, tail=f"{head}\n{order.content}", admin=admin)
    if order.content in rendered.text:
        return rendered
    document = BufferedInputFile(order.content.encode(), filename=f"order-{order.id}.txt")
    await bot.send_document(order.user_id, document, caption=t("Заказ №{id}", id=order.id))
    return await compose(uow, key, tail=f"{head}\n{t(IN_FILE)}", admin=admin)
