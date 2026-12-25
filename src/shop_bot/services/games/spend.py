"""What a play spends: the try it takes, or the game stars it costs, and the refusals the page
acts on (no tries, too few stars, a price raised since the page showed it)."""

from shop_bot.db.models.room import StarMove, TryKeyMove
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games.tries import price as try_price
from shop_bot.services.i18n import mark, t

NO_TRIES = mark("Попытки закончились. Бесплатная обновится в 00:00 по Москве — или купи ещё.")


class NoTries(Notice):
    """The free try of the day is spent and no bought try is left: the Mini App offers
    to buy some (it gets error "no_tries")."""


NO_STARS = mark("Не хватает звёзд.")


class NoStars(Notice):
    """The player chose to pay for the play with the game stars and has too few: the Mini App
    offers to top up (it gets error "no_stars")."""


PRICE_CHANGED = mark("Цена попытки изменилась. Проверь новую цену и нажми ещё раз.")


class PriceChanged(Notice):
    """A play for stars costs more now than the page showed the player (the owner changed the
    price in between): nothing is spent, the page reads the price again (error "price_changed")."""


async def source_of(
    uow: Uow, user: User, free: bool, pay: str | None, shown: int | None = None
) -> tuple[str, int]:
    """The try this play will spend: the day's free one, a won one, else a bought one; with none
    left and `pay` "stars", a bought one paid with the stars to play with (bought before the top-up
    closed; the won ones are only to be taken out): (source, the stars it costs).
    `shown`: the price the page showed; a play that costs more now is refused."""
    if free:
        return "free", 0
    if (user.bonus_tries or 0) > 0:
        return "bonus", 0
    if (user.game_tries or 0) > 0:
        return "bought", 0
    stars = (await try_price(uow))[1] if pay == "stars" else 0
    if stars <= 0:
        raise NoTries(t(NO_TRIES))
    if shown is not None and stars > shown:
        raise PriceChanged(t(PRICE_CHANGED))
    if (user.game_stars or 0) - (user.game_stars_out or 0) < stars:  # the won ones are not played
        raise NoStars(t(NO_STARS))
    return "bought", stars


async def take(
    uow: Uow, user_id: int, source: str, stars: int, *, told: bool = True
) -> StarMove | TryKeyMove | None:
    """Takes what `source_of` chose: the stars, or the won or bought try. Its ledger row, whose
    `ref` the caller sets to the play; None for the day's free try, which the play's `day` takes.
    `told`: whether the analytics hear of the stars at once (WalletRepo.change)."""
    if source == "free":
        return None
    if stars:
        paid = await uow.wallet.change(user_id, -stars, "spin", told=told)
        if paid is None:
            raise NoStars(t(NO_STARS))
        return paid
    move = await uow.users.take_try(user_id, source, kind="play")
    if move is None:
        raise NoTries(t(NO_TRIES))
    return move
