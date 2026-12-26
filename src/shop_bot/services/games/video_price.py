"""What a video of the chests costs, in tries (owner 2026-12-24: the first video of a win is free,
the others are paid with tries; the won stars are only to be taken out).

One price for the three chests of a win (chests.py, chest_rest.py) and those of a «Скидка» sector
(sale.py): the setting `video_price_tries`. The default is 3: a video was 60 stars, 2.4 tries of 25,
and a try of a pack cost 18 to 23 then. The page sends the price it shows with every purchase (`shown`),
so nobody pays another one: not after the owner changed it, not from a page opened before
the prices were in tries."""

from shop_bot.repos.settings import int_of
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games.spend import NoTries
from shop_bot.services.i18n import mark, t

KEY = "video_price_tries"
PRICES = (2, 3, 4, 5, 6, 8, 10)  # what the owner picks from; of 1 a discount takes nothing
TOO_FEW = mark("Не хватает попыток. Купи ещё, и видео твоё.")
CHANGED = mark("Цена видео изменилась. Закрой игру и открой её снова.")


class PriceMoved(Notice):
    """The page shows another price than the purchase costs now (error "price_changed")."""


async def price(uow: Uow) -> int:
    """The tries one video costs."""
    return int_of(KEY, await uow.settings.get(KEY))


async def in_stars(uow: Uow, tries: int) -> int:
    """`tries` at the price of a single one: kept with an offer for the code before the prices in tries,
    which charges stars, should it run again."""
    return tries * await uow.settings.get_int("game_try_price_stars")


def less(tries: int, percent: int) -> int:
    """`tries` with `percent` off, in whole tries: rounded for the player, but never free."""
    return max(1, tries * (100 - percent) // 100)


async def pay(uow: Uow, user_id: int, play_id: int, cost: int, shown: int | None) -> int:
    """Takes `cost` tries for videos of the play's chests, the won ones first; how many of them were
    bought ones. The caller holds the player's writer lock and commits."""
    if shown != cost:
        raise PriceMoved(t(CHANGED))
    bought = await uow.users.take_tries(user_id, cost, kind="video", ref=play_id)
    if bought is None:
        raise NoTries(t(TOO_FEW))
    return bought
