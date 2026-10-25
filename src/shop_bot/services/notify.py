import logging

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError

from shop_bot.config import Settings
from shop_bot.db.models.shop import Order, TopUp
from shop_bot.keyboards.builder import cb, to_markup
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.payments.credit import Credit
from shop_bot.repos.uow import Uow
from shop_bot.services.money import money
from shop_bot.services.render import BtnSpec, Rows

logger = logging.getLogger(__name__)
# Delivered goods in admin messages: longer items are cut to stay under Telegram's 4096 limit.
ADMIN_CONTENT_CHARS = 1500

STATUS_LABELS = {
    "pending": "ждёт выдачи менеджером",
    "delivered": "выдан автоматически",
    "done": "выполнен",
    "cancelled": "отменён, деньги возвращены",
}

METHOD_LABELS = {"cryptobot": "CryptoBot", "stars": "Звёзды"}


async def who(uow: Uow, user_id: int) -> str:
    user = await uow.users.get(user_id)
    if user is not None and user.username:
        return f"@{user.username} (id {user_id})"
    return f"id {user_id}"


async def order_text(uow: Uow, order: Order) -> str:
    fmt = await money(uow)
    lines = [
        f"Заказ №{order.id} — {STATUS_LABELS.get(order.status, order.status)}",
        f"Товар: {order.product_name}",
        f"Цена: {fmt(order.price_cents)}",
    ]
    if order.discount_cents:
        lines.append(f"Скидка по промокоду {order.promo_code}: −{fmt(order.discount_cents)}")
    lines.append(f"Списано с баланса: {fmt(order.total_cents)}")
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
    rows: Rows = []
    if order.status == "pending":
        done = AdmCb(section="orders", action="done", item_id=order.id).pack()
        rows.append([cb("✅ Выполнен", done, "success")])
    if order.status != "cancelled":
        refund = AdmCb(section="orders", action="refund", item_id=order.id).pack()
        rows.append([cb("↩️ Отменить и вернуть деньги", refund, "danger")])
    rows.append([BtnSpec("💬 Написать покупателю", url=f"tg://user?id={order.user_id}")])
    return rows


async def to_admins(bot: Bot, config: Settings, text: str, rows: Rows | None = None) -> None:
    targets = [config.admin_chat_id] if config.admin_chat_id else sorted(config.admin_ids)
    for chat_id in targets:
        try:
            await bot.send_message(chat_id, text, reply_markup=to_markup(rows or []))
        except TelegramAPIError as error:
            logger.warning("Admin notification to %s failed: %s", chat_id, error)


async def order_to_admins(bot: Bot, config: Settings, uow: Uow, order: Order) -> None:
    headline = "🛒 Новый заказ — выдайте товар" if order.status == "pending" else "🛒 Новая покупка"
    text = f"{headline}\n\n{await order_text(uow, order)}"
    await to_admins(bot, config, text, order_actions(order))


async def to_client(bot: Bot, user_id: int, text: str) -> bool:
    try:
        await bot.send_message(user_id, text)
    except TelegramAPIError as error:
        logger.info("Client %s unreachable: %s", user_id, error)
        return False
    return True


async def topup_credited(
    bot: Bot, config: Settings, uow: Uow, topup: TopUp, note: str = ""
) -> None:
    """`note` is an extra line for the admins: a stars charge id, why it was credited so."""
    fmt = await money(uow)
    await to_client(bot, topup.user_id, f"✅ Баланс пополнен на {fmt(topup.amount_cents)}.")
    method = METHOD_LABELS.get(topup.method, topup.method)
    await to_admins(
        bot,
        config,
        f"💰 Пополнение {fmt(topup.amount_cents)} от {await who(uow, topup.user_id)}\n"
        f"Способ: {method}, пополнение №{topup.id}, счёт {topup.external_id or '—'}"
        + (f"\n{note}" if note else ""),
    )


async def referral_paid(bot: Bot, uow: Uow, order: Order) -> None:
    buyer = await uow.users.get(order.user_id)
    if not order.ref_bonus_cents or buyer is None or buyer.referrer_id is None:
        return
    fmt = await money(uow)
    await to_client(
        bot,
        buyer.referrer_id,
        f"🎁 Ваш реферал сделал покупку — вам начислено {fmt(order.ref_bonus_cents)}.",
    )


async def topup_underpaid(bot: Bot, config: Settings, uow: Uow, topup: TopUp, done: Credit) -> None:
    fmt = await money(uow)
    got, expected = fmt(done.received), fmt(topup.amount_cents)
    await to_client(
        bot,
        topup.user_id,
        f"⚠️ По счёту на {expected} пришло только {got}, поэтому баланс не пополнен. "
        "Напишите менеджеру — разберёмся.",
    )
    await to_admins(
        bot,
        config,
        f"⚠️ Неполная оплата от {await who(uow, topup.user_id)}: пришло {got} из {expected} "
        f"(счёт {topup.external_id}). Баланс не пополнен — разберитесь вручную.",
    )
