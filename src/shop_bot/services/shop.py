import json
from datetime import datetime

from shop_bot.db.models.catalog import Product, StockItem
from shop_bot.db.models.shop import Order, User
from shop_bot.repos.uow import Uow
from shop_bot.repos.users import InsufficientFunds
from shop_bot.services.entities import first_custom_emoji_id, load_entities, strip_custom_emoji
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import BASE, current, mark, product_text, t
from shop_bot.services.locks import buy_lock as _buy_lock
from shop_bot.services.pricing import Promo, Quote, make_quote, percent_of, usd
from shop_bot.services.promo import active_promo


class PriceChanged(Exception):
    """The total differs from the one the buyer confirmed."""


# Captions the bot puts before values on product, purchase and profile screens; the admin may restyle
# them with premium emoji. Each is stored as the setting <key> plus <key>_entities.
LABELS = {
    "price_label": mark("Цена:"),
    "label_product": mark("Товар:"),
    "label_total": mark("К оплате:"),
    "label_balance": mark("Ваш баланс:"),
    "label_short": mark("Не хватает"),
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


def button_name(product: Product) -> str:
    name, entities = product_text(product, "name")
    return strip_custom_emoji(name, entities) or name


def button_icon(product: Product) -> str | None:
    if product.icon_emoji_id:
        return product.icon_emoji_id
    return first_custom_emoji_id(load_entities(product_text(product, "name")[1]))


async def quote_for(
    uow: Uow, user: User, product: Product, now: datetime
) -> tuple[Quote, Promo | None]:
    promo = await active_promo(uow, user.promo_code, user.id, now)
    return make_quote(product.price_cents, promo), promo


def file_goods(product: Product) -> str:
    """What a file order shows as its goods; the document itself is sent separately."""
    if product.delivery != "file" or not product.file_id:
        return ""
    return f"📦 {product.file_name or 'Файл'}"


async def in_stock(uow: Uow, product: Product) -> bool:
    if product.delivery == "file":
        return bool(product.file_id)
    return product.delivery != "auto" or await uow.catalog.stock_left(product.id) > 0


async def _load(uow: Uow, user_id: int, product_id: int) -> tuple[User, Product]:
    user = await uow.users.get(user_id)
    product = await uow.catalog.product(product_id)
    if user is None or product is None or not product.active:
        raise Notice(t("Товар не найден. Откройте каталог заново."))
    await uow.refresh(user)
    await uow.refresh(product)
    return user, product


async def claim_goods(uow: Uow, product: Product) -> tuple[StockItem | None, str]:
    """The unit a sale hands out: the next free stock item (None for manual and file goods) and
    the text the order shows. The caller marks the item with its order id. Out of stock: Notice."""
    item = await uow.catalog.free_item(product.id) if product.delivery == "auto" else None
    if not await in_stock(uow, product) or (product.delivery == "auto" and item is None):
        raise Notice(t("Товар закончился. Загляните позже."))
    return item, item.content if item else file_goods(product)


async def buy(
    uow: Uow, user_id: int, product_id: int, now: datetime, expected_total: int | None = None
) -> Order:
    """Debit the balance and create the order exactly once per press."""
    async with _buy_lock:
        user, product = await _load(uow, user_id, product_id)
        quote, promo = await quote_for(uow, user, product, now)
        if expected_total is not None and quote.total != expected_total:
            raise PriceChanged
        item, goods = await claim_goods(uow, product)
        order = await uow.orders.add(
            Order(
                user_id=user.id,
                product_id=product.id,
                product_name=product.name,
                price_cents=quote.price,
                discount_cents=quote.discount,
                total_cents=quote.total,
                promo_code=promo.code if promo else None,
                status="delivered" if goods else "pending",
                content=goods,
                stock_fields=list(product.stock_fields) if item else [],
            )
        )
        await _charge(uow, user, order)
        if item is not None:
            item.order_id = order.id
        order.ref_bonus_cents = await _pay_referrer(uow, user, order)
        await _spend_promo(uow, user, promo)
        await uow.commit()
        return order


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


async def _spend_promo(uow: Uow, user: User, promo: Promo | None) -> None:
    user.promo_code = None
    if promo is not None:
        row = await uow.promos.by_code(promo.code)
        if row is not None:
            row.uses += 1


async def _pay_referrer(uow: Uow, user: User, order: Order) -> int:
    """The referrer earns a percent of what the referee actually paid for goods."""
    if user.referrer_id is None or await uow.users.get(user.referrer_id) is None:
        return 0
    bonus = percent_of(order.total_cents, await uow.settings.get_int("ref_percent"))
    if bonus > 0:
        await uow.users.add_balance(user.referrer_id, bonus, kind="referral", order_id=order.id)
    return bonus


# A refund cancels from any of these; "done" only from "pending".
REFUNDABLE = ("pending", "delivered", "done")


async def refund(uow: Uow, order: Order) -> bool:
    """Cancels the order and returns its total, exactly once.

    The conditional UPDATE comes first, so a concurrent refund or "done" in another session
    loses cleanly. The referrer's bonus is taken back; what their balance lacks becomes a debt."""
    async with _buy_lock:
        if not await uow.orders.move(order.id, REFUNDABLE, "cancelled"):
            await uow.rollback()
            await uow.refresh(order)
            return False
        await uow.refresh(order)
        await uow.users.add_balance(
            order.user_id, order.total_cents, kind="refund", order_id=order.id
        )
        buyer = await uow.users.get(order.user_id)
        if order.ref_bonus_cents and buyer is not None and buyer.referrer_id is not None:
            await uow.users.take_back_referral(
                buyer.referrer_id, order.ref_bonus_cents, order_id=order.id
            )
        await uow.commit()
        return True


async def mark_done(uow: Uow, order: Order) -> bool:
    """pending -> done in one statement; False when the order was refunded or done meanwhile."""
    moved = await uow.orders.move(order.id, ("pending",), "done")
    await uow.commit()
    await uow.refresh(order)
    return moved
