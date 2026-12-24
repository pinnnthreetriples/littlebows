"""A pack of tries bought with the game's stars (owner 2026-12-24: the days in a row give stars, and
the player buys himself tries with them). Only the stars to play with pay: the won ones are to be
taken out (repos/wallet.py PLAY_KINDS).

It costs the pack's own price (tries.py `wallet_stars`): the player's discount or promo code is for
a purchase with money, and there is no invoice here to use it up. The tries are bought ones, as a
play paid with these stars is; the stars count as played at once (repos/antifraud.py, gifts.py), so
the ledger's row keeps how many tries they gave (`ref`)."""

from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games.spend import NO_STARS, PRICE_CHANGED, NoStars, PriceChanged
from shop_bot.services.games.tries import quote
from shop_bot.services.i18n import t

METHOD = "wallet"  # what the page sends as the way to pay
LEDGER = "tries"


async def buy(uow: Uow, user_id: int, count: int, shown: int | None) -> None:
    """Takes the stars and adds the tries, and commits. A Notice, and nothing is taken: no such
    pack, another price than the page `shown`, too few stars to play with."""
    try:
        await uow.video_starter.lock(user_id)
        stars = (await quote(uow, count)).stars
        if shown != stars:
            raise PriceChanged(t(PRICE_CHANGED))
        if await uow.wallet.change(user_id, -stars, LEDGER, count) is None:
            raise NoStars(t(NO_STARS))
        await uow.users.add_tries(user_id, count, bonus=False)
        await uow.commit()
    except Notice:
        await uow.rollback()  # the writer lock goes at once
        raise
