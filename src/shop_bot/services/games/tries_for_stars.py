"""A pack of tries bought from the player's account, the way to pay «Со счёта» (owner 2026-12-26): with
the stars he won or was given, the same he could take out (withdraw.py). Old ones that are only to play
with, if he has some left, go first.

It costs the pack's own price (tries.py `wallet_stars`): the player's discount or promo code is for
a purchase with money, and there is no invoice here to use it up. The tries are ordinary bought ones.
But no money came with them: such a purchase is no deposit, its plays are not counted as played for a
withdrawal (repos/antifraud.py) nor as spent for the home's gifts (repos/gifts.py). Otherwise the same
stars going round, won, paid and won again, would open the way out and the gifts by themselves.

The ledger's row keeps how many tries they gave (`ref`) and the buyer's `request_id`: a page that lost
the answer asks again, and pays once."""

from shop_bot.repos.uow import Uow
from shop_bot.services import suspicion
from shop_bot.services.errors import Notice
from shop_bot.services.games.spend import NO_STARS, PRICE_CHANGED, NoStars, PriceChanged
from shop_bot.services.games.tries import quote
from shop_bot.services.i18n import mark, t
from shop_bot.services.identity import is_web_guest
from shop_bot.services.payables import own_price
from shop_bot.services.throttle import cooldown
from shop_bot.services.web_scope import in_web

SWITCH = "tries_account_enabled"  # the owner's: «💰 Попытки со счёта» in «🍀 Зона удачи»
METHOD = "wallet"  # what the page sends as the way to pay
LEDGER = "tries"
TAKEN = mark("Этот запрос уже использован.")
OFF = mark("Оплата со счёта сейчас недоступна. Выбери другой способ оплаты.")


class AccountOff(Notice):
    """The account pays for nothing here (the page gets error "account_off")."""


def his_own(user_id: int) -> bool:
    """It is Telegram that says who asks. A session of the site proves less, and these stars are as good
    as money: they can be taken out."""
    return not (is_web_guest(user_id) or in_web())


async def offered(uow: Uow, user_id: int) -> bool:
    """This way to pay is there: the owner has it on, and the account is the asker's own."""
    return his_own(user_id) and await uow.settings.get_bool(SWITCH)


async def buy(
    uow: Uow,
    user_id: int,
    count: int,
    shown: int | None,
    request_id: str,
    *,
    pause: bool = True,
) -> None:
    """Takes the stars and adds the tries, and commits; a repeated `request_id` takes nothing more.
    A Notice, and nothing is taken: the account does not pay here, no such pack, another price than the
    page `shown`, too few stars, a purchase right after another (not without `pause`: the bot asks for
    each on a screen of its own)."""
    try:
        await uow.video_starter.lock(user_id)
        known = await uow.wallet.move_by_request(request_id)
        if known is not None:
            if known.user_id != user_id:
                suspicion.record(suspicion.FOREIGN, user_id)
                raise Notice(t(TAKEN))
            await uow.rollback()  # done before: the writer lock goes at once
            return
        if not await offered(uow, user_id):
            raise AccountOff(t(OFF))
        stars = own_price(await quote(uow, count)).stars
        if shown != stars:
            raise PriceChanged(t(PRICE_CHANGED))
        if pause:
            cooldown(
                "web_buy", user_id
            )  # after the price: the next press, at the new one, may come
        paid = await uow.wallet.change(user_id, -stars, LEDGER, count, request_id=request_id)
        if paid is None:
            raise NoStars(t(NO_STARS))
        await uow.users.add_tries(
            user_id, count, bonus=False, kind="stars", ref=paid.id, account_stars=stars
        )
        await uow.commit()
    except BaseException:  # Includes cancellation: never leave a writer lock open.
        await uow.rollback()
        raise
