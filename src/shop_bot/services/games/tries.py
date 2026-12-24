"""Bought game tries: a pack of 1, 5 or 10 tries, paid through the common payment flow.

One price for every game, in Stars and in dollars, set in the settings
(`game_try_price_stars`, `game_try_price_cents`); a pack costs count × price. The tries are a
counter on the user (`users.game_tries`) that any game spends after the day's free try and the
won tries (`users.bonus_tries`); the player sees both as one balance. The
invoice's delivery (`deliver`) adds them exactly once, like any payable (services/payables.py)."""

from typing import Any

from aiogram import Bot

from shop_bot.db.models.invoices import Invoice
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import mark, t
from shop_bot.services.payables import Kind, Payable, discount_for, take_off
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose

KEY = "game_tries"  # the promo scope too (services/promo.py SCOPES)
PACKS = (1, 5, 10)
BAD_PACK = mark("Выбери пакет: 1, 5 или 10 попыток.")
# A pack's button; the packs are 1, 5 and 10, so Russian needs only these two forms.
PACK_ONE = mark("{count} попытка — {stars} ⭐ ({price})")
PACK_MANY = mark("{count} попыток — {stars} ⭐ ({price})")


async def price(uow: Uow) -> tuple[int, int]:
    """(cents, stars) of one try."""
    return (
        await uow.settings.get_int("game_try_price_cents"),
        await uow.settings.get_int("game_try_price_stars"),
    )


async def terms(uow: Uow) -> dict[str, Any]:
    """The price of a try and the packs, as the Mini App and the bot's menu show them."""
    return terms_of(*await price(uow))


def terms_of(cents: int, stars: int) -> dict[str, Any]:
    """`terms` for prices already read."""
    return {
        "price_cents": cents,
        "price_stars": stars,
        "packs": [{"count": n, "cents": n * cents, "stars": n * stars} for n in PACKS],
    }


async def terms_for(uow: Uow, user_id: int, cents: int, stars: int) -> dict[str, Any]:
    """`terms_of` with the packs at what this player is asked for them: his promo code or his own
    discount is off (payables.py), as in the invoice."""
    terms = terms_of(cents, stars)
    percent = (await discount_for(uow, user_id, _payable(1, cents, stars))).percent
    for pack in terms["packs"]:
        pack["cents"], pack["stars"] = (
            take_off(pack["cents"], percent),
            take_off(pack["stars"], percent),
        )
    return terms


def pack_label(pack: dict[str, int]) -> str:
    """«1 попытка — 25 ⭐ ($0.50)»: the pack's button in the bot."""
    form = PACK_ONE if pack["count"] == 1 else PACK_MANY
    return t(form, count=pack["count"], stars=pack["stars"], price=usd(pack["cents"]))


async def quote(uow: Uow, count: int) -> Payable:
    if count not in PACKS:
        raise Notice(t(BAD_PACK))
    return _payable(count, *await price(uow))


def _payable(count: int, cents: int, stars: int) -> Payable:
    return Payable(
        kind=KEY,
        item=count,
        title=t("Попытки в играх: {count}", count=count),
        description=t("Попыток в любой игре зоны удачи: {count}", count=count),
        cents=count * cents,
        stars=count * stars,
    )


async def deliver(uow: Uow, invoice: Invoice) -> None:
    """Adds the bought tries; no order is made."""
    await uow.users.add_tries(
        invoice.user_id, invoice.item, bonus=False, kind="buy", ref=invoice.id
    )


async def bought_screen(uow: Uow, _bot: Bot, invoice: Invoice, admin: bool = False) -> Rendered:
    user = await uow.users.get(invoice.user_id)
    tail = t("Попыток на счёте: {count}", count=user.tries_balance if user else invoice.item)
    return await compose(uow, "tries_bought", tail=tail, admin=admin)


# Code 3: 2 is kept for «💎 Полный доступ». The code never changes once buttons carry it.
KIND = Kind(code=3, key=KEY, quote=quote, deliver=deliver, screen=bought_screen, back="tries")
