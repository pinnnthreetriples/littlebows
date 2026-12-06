"""The price lines of the payment screen: the plain ones, or the old price struck out and the
discounted one next to it when a promo code or the personal discount is applied."""

from aiogram.types import MessageEntity

from shop_bot.services.entities import utf16_len
from shop_bot.services.i18n import t
from shop_bot.services.lifetime import utc_now
from shop_bot.services.payables import Payable, Price
from shop_bot.services.pricing import usd


def price_head(
    payable: Payable, price: Price, dollars_only: bool = False
) -> tuple[str, list[MessageEntity]]:
    """The item, its prices and its own text, when it has one. `dollars_only`: no Stars line,
    where Stars cannot be paid (Discord)."""
    text, entities = _prices(payable, price, dollars_only)
    if not payable.details:
        return text, entities
    shift = utf16_len(text) + 2  # the blank line between the prices and the text
    moved = [e.model_copy(update={"offset": e.offset + shift}) for e in payable.details_entities]
    return f"{text}\n\n{payable.details}", [*entities, *moved]


def clock(seconds: float) -> str:
    """«23:41»: hours and minutes left, never below 00:01 while anything is left."""
    minutes = max(1, int(seconds + 59) // 60) if seconds > 0 else 0
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def _promo_line(price: Price) -> str:
    discount = price.discount
    if discount.ends_at is not None:  # the personal discount: no code, but a time limit
        left = clock((discount.ends_at - utc_now()).total_seconds())
        return t(
            "🏷 Личная скидка −{percent}% · осталось {left}", percent=discount.percent, left=left
        )
    return t("🏷 Промокод {code}: −{percent}%", code=discount.code, percent=discount.percent)


def _prices(payable: Payable, price: Price, dollars_only: bool) -> tuple[str, list[MessageEntity]]:
    """The item and its prices; ~~old~~ new for both Stars and dollars under a promo code."""
    if price.discount.code is None and dollars_only:
        return t("{title}\n💲 {price}", title=payable.title, price=usd(price.cents)), []
    if price.discount.code is None:
        text = t(
            "{title}\n⭐ {stars} · 💲 {price}",
            title=payable.title,
            stars=price.stars,
            price=usd(price.cents),
        )
        return text, []
    promo = _promo_line(price)
    stars = [] if dollars_only else [(str(payable.stars), True), (f" {price.stars} · 💲 ", False)]
    pieces = [
        (f"{payable.title}\n" + ("💲 " if dollars_only else "⭐ "), False),
        *stars,
        (usd(payable.cents), True),
        (f" {usd(price.cents)}\n{promo}", False),
    ]
    text, entities = "", []
    for piece, struck in pieces:
        if struck:
            entities.append(
                MessageEntity(type="strikethrough", offset=utf16_len(text), length=utf16_len(piece))
            )
        text += piece
    return text, entities
