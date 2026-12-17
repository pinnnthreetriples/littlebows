"""Bought videos on the buyer's screens: shown in the text when they fit, otherwise sent as a file."""

from aiogram import Bot
from aiogram.types import BufferedInputFile

from shop_bot.db.models.shop import Order
from shop_bot.repos.uow import Uow
from shop_bot.services.channel_posts import is_telegram_url, parse_post
from shop_bot.services.discord_archive import parse_jump
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import mark, t
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.screens import compose
from shop_bot.services.video_delivery import DeliveryPending, run

IN_FILE = mark("Товар не помещается в сообщение, поэтому он отправлен отдельным файлом.")
IN_CHAT = mark("Видео уже в чате с ботом")


async def send_order_posts(uow: Uow, bot: Bot, order: Order) -> None:
    if not await uow.deliveries.enqueue(order):
        return
    await uow.commit()
    await run(uow, bot, order.id)
    if not await uow.deliveries.complete(order.id):
        raise DeliveryPending()
    await uow.commit()


async def goods_screen(
    uow: Uow,
    bot: Bot,
    order: Order,
    key: str,
    head: str,
    admin: bool,
    slots: dict[str, Rows] | None = None,
) -> Rendered:
    """The screen `key` with `head` and the goods; Telegram's length limit never cuts them.
    `slots` fill the screen's `slot:` buttons."""
    lines = [line.strip() for line in order.content.splitlines() if line.strip()]
    posts = [parse_post(line) for line in lines]
    if any(is_telegram_url(line) and p is None for line, p in zip(lines, posts, strict=True)):
        raise Notice(t("Видео временно недоступно. Обратись в поддержку."))
    # A video of the Discord archive channel is sent to the DMs like a Telegram post to the chat:
    # its private message link is for the shop, not for the buyer.
    in_dm = [parse_jump(line) is not None for line in lines]
    has_posts = any(p is not None for p in posts) or any(in_dm)
    external_links = [
        line for line, p, dm in zip(lines, posts, in_dm, strict=True) if p is None and not dm
    ]

    if not admin:
        await send_order_posts(uow, bot, order)
    lead = f"{head}\n\n" if head else ""  # a screen whose own text already says it has no head
    first = f"{head}\n" if head else ""

    if has_posts and not external_links:
        note = f"👇 {t(IN_CHAT)}"
        tail = f"{lead}{note}"
        return await compose(uow, key, tail=tail, admin=admin, slots=slots)

    if has_posts and external_links:
        note = f"👇 {t(IN_CHAT)}"
        ext_text = "\n".join(external_links)
        tail = f"{lead}{ext_text}\n\n{note}"
        return await compose(uow, key, tail=tail, admin=admin, slots=slots)

    rendered = await compose(uow, key, tail=f"{first}{order.content}", admin=admin, slots=slots)
    if order.content in rendered.text:
        return rendered
    document = BufferedInputFile(order.content.encode(), filename=f"order-{order.id}.txt")
    await bot.send_document(order.user_id, document, caption=t("Заказ №{id}", id=order.id))
    return await compose(uow, key, tail=f"{first}{t(IN_FILE)}", admin=admin, slots=slots)
