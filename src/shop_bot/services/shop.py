import json

from shop_bot.db.models.shop import Order, User
from shop_bot.repos.uow import Uow
from shop_bot.repos.users import InsufficientFunds
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import BASE, current, mark, t
from shop_bot.services.locks import buy_lock as _buy_lock
from shop_bot.services.pricing import usd

# Captions the bot puts before values on the profile; the admin may restyle them with premium
# emoji. Each is stored as the setting <key> plus <key>_entities.
LABELS = {
    "label_name": mark("Имя:"),
    "label_id": mark("ID:"),
    "label_tag": mark("Тег:"),
    "label_profile_balance": mark("Баланс:"),
    "label_purchases": mark("Покупок:"),
    "label_promo": mark("Промокод на следующую покупку:"),
}


def _stored(key: str) -> str:
    """Russian captions are the settings themselves; other languages are stored next to them."""
    return key if current() == BASE else f"{key}@{current()}"


async def label(uow: Uow, key: str) -> tuple[str, list[dict]]:
    text = await uow.settings.get(_stored(key))
    if not text:  # a language the admin has not restyled: the shipped translation, plain
        return t(LABELS[key]), []
    return text, json.loads(await uow.settings.get(f"{_stored(key)}_entities") or "[]")


async def set_label(uow: Uow, key: str, text: str, entities: list[dict]) -> None:
    await uow.settings.set(_stored(key), text)
    await uow.settings.set(f"{_stored(key)}_entities", json.dumps(entities))


async def _charge(uow: Uow, user: User, order: Order) -> None:
    """Debit the order total; without enough money the order is dropped with the transaction."""
    have = user.balance_cents
    try:
        await uow.users.add_balance(user.id, -order.total_cents, kind="purchase", order_id=order.id)
    except InsufficientFunds:
        await uow.rollback()
        raise Notice(
            t(
                "Недостаточно средств: нужно {need}, на балансе {have}. Пополните баланс в профиле.",
                need=usd(order.total_cents),
                have=usd(have),
            )
        ) from None


# A refund cancels from any of these; "done" only from "pending".
REFUNDABLE = ("pending", "delivered", "done")


async def refund(uow: Uow, order: Order) -> bool:
    """Cancels the order and returns its total, exactly once.

    The conditional UPDATE comes first, so a concurrent refund or "done" in another session
    loses cleanly."""
    async with _buy_lock:
        if not await uow.orders.move(order.id, REFUNDABLE, "cancelled"):
            await uow.rollback()
            await uow.refresh(order)
            return False
        await uow.refresh(order)
        await uow.users.add_balance(
            order.user_id, order.total_cents, kind="refund", order_id=order.id
        )
        await uow.commit()
        return True


async def mark_done(uow: Uow, order: Order) -> bool:
    """pending -> done in one statement; False when the order was refunded or done meanwhile."""
    moved = await uow.orders.move(order.id, ("pending",), "done")
    await uow.commit()
    await uow.refresh(order)
    return moved
