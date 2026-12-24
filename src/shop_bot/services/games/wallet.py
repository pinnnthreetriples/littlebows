"""The player's star wallet of the games: won in the secret room (room.py) and taken out
(withdraw.py). The stars are not sold (owner 2026-12-24: tries pay for the plays and the videos): the
switch `game_topup_enabled` is off, and only it opens the top-up below again, here, in the bot and on
the page. Stars bought before pay for plays until they are gone (spend.py).

One Telegram Star bought is one game star. A pack is a payable of its own kind (services/payables.py):
the invoice's delivery credits `invoice.item` stars with a `topup` row of the ledger, once. It is
paid with Telegram Stars or CryptoBot, as the page asks (webapp/api_room.py)."""

from typing import Any

from aiogram import Bot

from shop_bot.db.models.invoices import Invoice
from shop_bot.repos.settings import DEFAULTS
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games.tries import price
from shop_bot.services.i18n import mark, t
from shop_bot.services.payables import Kind, Payable
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose

KEY = "game_stars"
TOPUP_KEY = "game_topup_enabled"
PACKS_KEY = "game_star_packs"  # the owner's packs: "50,100,250,500" (room_editor.py)
# One's own amount (the owner, 2026-12-19): besides the packs, any whole number of stars in these
# bounds; the page offers it as «СВОЯ СУММА» and says the bounds (view.py).
CUSTOM_MIN, CUSTOM_MAX = 10, 10_000
CLOSED = mark("Звёзды больше не продаются: играй и открывай видео за попытки.")
BAD_PACK = mark("Выбери пакет звёзд из списка.")
NO_WALLET = mark("Игровой счёт не найден.")


def packs_of(value: str) -> list[int]:
    """The packs a setting's text names; a broken one reads as the default."""
    parts = value.split(",")
    if not all(p.strip().isdecimal() for p in parts):
        parts = DEFAULTS[PACKS_KEY].split(",")
    return [int(p) for p in parts]


def topup_json(cfg: dict[str, str]) -> dict[str, Any] | None:
    """What the page sells, by the settings read together (view.py); None: the top-up is closed."""
    if cfg[TOPUP_KEY] != "1":
        return None
    return {"packs": packs_of(cfg[PACKS_KEY]), "min": CUSTOM_MIN, "max": CUSTOM_MAX}


async def packs(uow: Uow) -> list[int]:
    """The stars a player can buy, smallest first."""
    return packs_of(await uow.settings.get(PACKS_KEY))


def own_amount(count: int) -> bool:
    return CUSTOM_MIN <= count <= CUSTOM_MAX


async def sold(uow: Uow) -> bool:
    """The top-up is open."""
    return await uow.settings.get_bool(TOPUP_KEY)


async def quote(uow: Uow, count: int) -> Payable:
    if not await sold(uow):
        raise Notice(t(CLOSED))
    if count not in await packs(uow) and not own_amount(count):
        raise Notice(t(BAD_PACK))
    cents, stars = await price(uow)
    # The dollar price (CryptoBot's): a game star costs what a star of the try's price does, so
    # a try bought through topped-up stars costs the same as one bought with CryptoBot directly.
    dollars = cents * count // stars if stars > 0 else count
    return Payable(
        kind=KEY,
        item=count,
        title=t("Звёзды для игр: {count}", count=count),
        description=t("Звёзд на игровом счёте: {count}", count=count),
        cents=max(1, dollars),
        stars=count,
    )


async def deliver(uow: Uow, invoice: Invoice) -> None:
    """Credits the bought stars; no order is made. With no player to credit nothing is written
    and a Notice keeps the invoice "paid": the owner is told (services/fulfil.py)."""
    if await uow.wallet.change(invoice.user_id, invoice.item, "topup", invoice.id) is None:
        raise Notice(t(NO_WALLET))


async def bought_screen(uow: Uow, _bot: Bot, invoice: Invoice, admin: bool = False) -> Rendered:
    user = await uow.users.get(invoice.user_id)
    tail = t("Звёзд на счёте: {count}", count=user.game_stars if user else invoice.item)
    return await compose(uow, "stars_bought", tail=tail, admin=admin)


# Code 5: 1-4 are taken (videos, full access, tries, premium); it never changes once buttons carry it.
KIND = Kind(code=5, key=KEY, quote=quote, deliver=deliver, screen=bought_screen, back="stars_topup")
