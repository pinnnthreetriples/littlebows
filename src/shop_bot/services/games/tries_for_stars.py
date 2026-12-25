"""A pack of tries bought with the game's stars. Only the stars to play with pay, old ones, once bought or
given for that, while a player has some left: the won ones and the gifts of now are to be taken out
(repos/wallet.py PLAY_KINDS).

It costs the pack's own price (tries.py `wallet_stars`): the player's discount or promo code is for
a purchase with money, and there is no invoice here to use it up. The tries are bought ones, as a
play paid with these stars is; the stars count as played at once (repos/antifraud.py, gifts.py). The
ledger's row keeps how many tries they gave (`ref`) and the page's `request_id`: a page that lost the
answer asks again, and pays once."""

from shop_bot.repos.uow import Uow
from shop_bot.services import suspicion
from shop_bot.services.errors import Notice
from shop_bot.services.games.spend import NO_STARS, PRICE_CHANGED, NoStars, PriceChanged
from shop_bot.services.games.tries import quote
from shop_bot.services.i18n import mark, t
from shop_bot.services.payables import own_price
from shop_bot.services.throttle import cooldown

METHOD = "wallet"  # what the page sends as the way to pay
LEDGER = "tries"
TAKEN = mark("Этот запрос уже использован.")


async def buy(uow: Uow, user_id: int, count: int, shown: int | None, request_id: str) -> None:
    """Takes the stars and adds the tries, and commits; a repeated `request_id` takes nothing more.
    A Notice, and nothing is taken: no such pack, another price than the page `shown`, too few stars
    to play with, a purchase right after another."""
    try:
        await uow.video_starter.lock(user_id)
        known = await uow.wallet.move_by_request(request_id)
        if known is not None:
            if known.user_id != user_id:
                suspicion.record(suspicion.FOREIGN, user_id)
                raise Notice(t(TAKEN))
            await uow.rollback()  # done before: the writer lock goes at once
            return
        stars = own_price(await quote(uow, count)).stars
        if shown != stars:
            raise PriceChanged(t(PRICE_CHANGED))
        cooldown("web_buy", user_id)  # after the price: the next press, at the new one, may come
        paid = await uow.wallet.change(user_id, -stars, LEDGER, count, request_id=request_id)
        if paid is None:
            raise NoStars(t(NO_STARS))
        await uow.users.add_tries(user_id, count, bonus=False, kind="stars", ref=paid.id)
        await uow.commit()
    except BaseException:  # Includes cancellation: never leave a writer lock open.
        await uow.rollback()
        raise
