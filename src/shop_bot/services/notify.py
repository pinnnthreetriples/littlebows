import logging

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError

from shop_bot.config import Settings
from shop_bot.db.models.shop import Order
from shop_bot.keyboards.builder import to_markup
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import BASE, mark, t, using
from shop_bot.services.live_screen import notify
from shop_bot.services.pricing import usd
from shop_bot.services.render import BtnSpec, Rows

logger = logging.getLogger(__name__)
# Delivered goods in admin messages: longer items are cut to stay under Telegram's 4096 limit.
ADMIN_CONTENT_CHARS = 1500

STATUS_LABELS = {
    "pending": mark("ждёт выдачи менеджером"),
    "delivered": mark("выдан автоматически"),
    "done": mark("выполнен"),
    "cancelled": mark("отменён"),
}


async def who(uow: Uow, user_id: int) -> str:
    user = await uow.users.get(user_id)
    if user is not None and user.username:
        return f"@{user.username} (id {user_id})"
    return f"id {user_id}"


async def order_text(uow: Uow, order: Order) -> str:
    lines = [
        f"Заказ №{order.id} — {STATUS_LABELS.get(order.status, order.status)}",
        f"Товар: {order.product_name}",
        f"Цена: {usd(order.price_cents)}",
    ]
    if order.discount_cents:
        lines.append(f"Скидка по промокоду {order.promo_code}: −{usd(order.discount_cents)}")
    lines.append(f"Оплачено: {usd(order.total_cents)}")
    lines.append(f"Покупатель: {await who(uow, order.user_id)}")
    if order.content:
        lines.append(f"Выдано:\n{_admin_content(order.content)}")
    return "\n".join(lines)


def _admin_content(content: str) -> str:
    if len(content) <= ADMIN_CONTENT_CHARS:
        return content
    return (
        f"{content[:ADMIN_CONTENT_CHARS]}…\n(обрезано: всего {len(content)} символов, "
        "покупатель получил товар полностью)"
    )


def order_actions(order: Order) -> Rows:
    return [[BtnSpec("💬 Написать покупателю", url=f"tg://user?id={order.user_id}")]]


def admin_targets(config: Settings) -> list[int]:
    return [config.admin_chat_id] if config.admin_chat_id else sorted(config.admin_ids)


async def to_admins(bot: Bot, config: Settings, text: str, rows: Rows | None = None) -> None:
    for chat_id in admin_targets(config):
        try:
            await bot.send_message(chat_id, text, reply_markup=to_markup(rows or []))
        except TelegramAPIError as error:
            logger.warning("Admin notification to %s failed: %s", chat_id, error)


async def to_client(bot: Bot, uow: Uow, user_id: int, text: str, /, **values: object) -> bool:
    """`text` (Russian, with {values}) in the client's language, whoever caused the message."""
    user = await uow.users.get(user_id)
    with using(user.lang if user is not None and user.lang else BASE):
        return await notify(bot, user_id, t(text, **values))
