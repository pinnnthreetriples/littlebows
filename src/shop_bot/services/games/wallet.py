"""The player's star wallet of the games: topped up with Telegram Stars through the common
payment flow, spent on plays (play.py) and won in the secret room (room.py).

One Telegram Star bought is one game star. A pack is a payable of its own kind (services/payables.py):
the invoice's delivery credits `invoice.item` stars with a `topup` row of the ledger, once. Only
Telegram Stars pay for it (the web API opens the invoice with that method)."""

from typing import Any

from aiogram import Bot

from shop_bot.db.models.invoices import Invoice
from shop_bot.repos.settings import DEFAULTS
from shop_bot.repos.uow import Uow
from shop_bot.repos.wallet import iso
from shop_bot.services.errors import Notice
from shop_bot.services.games.tries import price
from shop_bot.services.i18n import mark, t
from shop_bot.services.payables import Kind, Payable
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose

KEY = "game_stars"
PACKS_KEY = "game_star_packs"  # the owner's packs: "50,100,250,500" (room_editor.py)
BAD_PACK = mark("Выберите пакет звёзд из списка.")
NO_WALLET = mark("Игровой счёт не найден.")


def packs_of(value: str) -> list[int]:
    """The packs a setting's text names; a broken one reads as the default."""
    parts = value.split(",")
    if not all(p.strip().isdecimal() for p in parts):
        parts = DEFAULTS[PACKS_KEY].split(",")
    return [int(p) for p in parts]


async def packs(uow: Uow) -> list[int]:
    """The stars a player can buy, smallest first."""
    return packs_of(await uow.settings.get(PACKS_KEY))


async def quote(uow: Uow, count: int) -> Payable:
    if count not in await packs(uow):
        raise Notice(t(BAD_PACK))
    cents, stars = await price(uow)
    # The dollar price only keeps the payable valid (CryptoBot is never offered for it): the
    # try's price in dollars per star it costs.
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
KIND = Kind(code=5, key=KEY, quote=quote, deliver=deliver, screen=bought_screen, back="games")


async def history_json(uow: Uow, user_id: int, before: int | None) -> dict[str, Any]:
    moves, after = await uow.wallet.history(user_id, before)
    items = [
        {"id": m.id, "kind": m.kind, "amount": m.amount, "at": iso(m.created_at)} for m in moves
    ]
    return {"items": items, "next": after}
