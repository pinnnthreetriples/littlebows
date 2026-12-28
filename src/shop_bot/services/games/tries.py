"""Bought game tries: a pack of `PACKS`, paid through the common payment flow.

One price for every game, in Stars and in dollars, set in the settings
(`game_try_price_stars`, `game_try_price_cents`); a pack costs count × price less its own percent, the
more tries the bigger. The percent does not add up with the player's code or discount: the bigger
one is taken (payables.py). No code sells a try for less than the biggest pack does (`cheapest`): the
games' prizes are judged by that price, so a cheaper try could give back more than it cost. Only a
100% code gives tries for nothing, FREE_MOST at most. `was_stars` of a pack is
what as many single tries cost: the price the page strikes out, never a made-up one. The tries are a
counter on the user (`users.game_tries`) that any game spends after the day's free try and the
won tries (`users.bonus_tries`); the player sees both as one balance. The
invoice's delivery (`deliver`) adds them exactly once, like any payable (services/payables.py)."""

from typing import Any

from aiogram import Bot

from shop_bot.db.models.invoices import Invoice
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import mark, t
from shop_bot.services.payables import Kind, Payable, discount_for, price_with, take_off
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose

KEY = "game_tries"  # the promo scope too (services/promo.py SCOPES)
# How many tries: the percent off (owner 2026-12-24: 5-6 packs, the biggest a whole chest; 2026-12-26: 10 %
# at most). A bigger percent makes every star paid return more: economics.py checks the return at the
# cheapest try.
PACKS = {1: 0, 5: 3, 10: 5, 25: 6, 50: 8, 100: 10}
BEST_OFF = max(PACKS.values())  # also the most a code or a discount takes off (`_payable`)
FREE_MOST = 10  # the biggest pack there was when the 100% codes for the tries were made
BAD_PACK = mark("Выбери пакет попыток из списка.")
# A pack's button; every pack but the single try ends in 0 or 5, so Russian needs only these two forms.
PACK_ONE = mark("{count} попытка — {stars} ⭐ ({price})")
PACK_MANY = mark("{count} попыток — {stars} ⭐ ({price})")


async def price(uow: Uow) -> tuple[int, int]:
    """(cents, stars) of one try."""
    return (
        await uow.settings.get_int("game_try_price_cents"),
        await uow.settings.get_int("game_try_price_stars"),
    )


def cheapest(stars: float) -> float:
    """What a try costs in the pack with the biggest discount, for a single one at `stars`: every
    check of the return counts from it."""
    return stars * (100 - BEST_OFF) / 100


async def cheapest_stars(uow: Uow) -> float:
    return cheapest((await price(uow))[1])


async def terms(uow: Uow) -> dict[str, Any]:
    """The price of a try and the packs, as the Mini App and the bot's menu show them."""
    return terms_of(*await price(uow))


def terms_of(cents: int, stars: int) -> dict[str, Any]:
    """`terms` for prices already read."""
    return {
        "price_cents": cents,
        "price_stars": stars,
        "packs": [
            {
                "count": n,
                "cents": take_off(n * cents, off),
                "stars": take_off(n * stars, off),
                "was_stars": n * stars,
                "wallet_stars": take_off(n * stars, off),
            }
            for n, off in PACKS.items()
        ],
    }


async def terms_for(uow: Uow, user_id: int, cents: int, stars: int) -> dict[str, Any]:
    """`terms_of` with the packs at what this player is asked for them: his promo code or his own
    discount, when it is bigger than the pack's (payables.py), as in the invoice."""
    terms = terms_of(cents, stars)
    # one read for all the packs: a payable nothing is off yet, which any code fits
    discount = await discount_for(uow, user_id, _payable(1, cents, stars, 0))
    for pack in terms["packs"]:
        asked = price_with(_payable(pack["count"], cents, stars, PACKS[pack["count"]]), discount)
        pack["cents"], pack["stars"] = asked.cents, asked.stars
    return terms


def pack_label(pack: dict[str, int]) -> str:
    """«50 попыток — 1150 ⭐ ($23) · −8%»: the pack's button in the bot."""
    form = PACK_ONE if pack["count"] == 1 else PACK_MANY
    label = t(form, count=pack["count"], stars=pack["stars"], price=usd(pack["cents"]))
    off = PACKS[pack["count"]]
    return f"{label} · −{off}%" if off else label


async def quote(uow: Uow, count: int) -> Payable:
    if count not in PACKS:
        raise Notice(t(BAD_PACK))
    return _payable(count, *await price(uow), PACKS[count])


def _payable(count: int, cents: int, stars: int, off: int) -> Payable:
    return Payable(
        kind=KEY,
        item=count,
        title=t("Попытки в играх: {count}", count=count),
        description=t("Попыток в любой игре зоны удачи: {count}", count=count),
        cents=count * cents,
        stars=count * stars,
        own_off=off,
        most_off=BEST_OFF,
        may_be_free=count <= FREE_MOST,
    )


async def deliver(uow: Uow, invoice: Invoice) -> None:
    """Adds the bought tries; no order is made."""
    await uow.users.add_tries(
        invoice.user_id, invoice.item, bonus=False, kind="buy", ref=invoice.id
    )


async def bought_screen(uow: Uow, _bot: Bot, invoice: Invoice, admin: bool = False) -> Rendered:
    return await added_screen(uow, invoice.user_id, admin)


async def added_screen(uow: Uow, user_id: int, admin: bool = False) -> Rendered:
    user = await uow.users.get(user_id)
    tail = t("Попыток на счёте: {count}", count=user.tries_balance if user else 0)
    return await compose(uow, "tries_bought", tail=tail, admin=admin)


# Code 3: 2 is kept for «💎 Полный доступ». The code never changes once buttons carry it.
KIND = Kind(code=3, key=KEY, quote=quote, deliver=deliver, screen=bought_screen, back="tries")
