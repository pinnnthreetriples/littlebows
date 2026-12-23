"""What a game prize is called and is worth: a number of videos from the shop's video archive,
tries (they go to the player's won tries, `users.bonus_tries`) or a discount on regular videos:
three chests with the percent off at once (services/games/sale.py) or, a `coupon`, a 24-hour code
(services/game_discount.py).

A prize has the owner's own name (`title`, Russian) translated into every language (`titles`,
by services/auto_translate.py), or none: then it is «Пусто» / «N видео» / «🎟 Попытка» /
«🎟 Попытки ×N» / «Скидка N%» / «Купон N%»."""

from collections.abc import Mapping

from shop_bot.db.models.games import GamePrize
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import chain, current, mark, t

EMPTY = mark("Пусто")
TRY = mark("🎟 Попытка")
TRIES = mark("🎟 Попытки ×{count}")
DISCOUNT = mark("Скидка {percent}%")
COUPON = mark("Купон {percent}%")
COUPON_WORD = "купон"


def videos_word(n: int, tries: int = 0, discount: int = 0, coupon: bool = False) -> str:
    """The prize as the admin reads it: «3 видео», «🎟 попытка», «🎟 попыток: 3», «скидка 25%»,
    «купон 25%» or «пусто»."""
    if n > 0:
        return f"{n} видео"
    if discount > 0:
        return f"{COUPON_WORD if coupon else 'скидка'} {discount}%"
    if tries > 1:
        return f"🎟 попыток: {tries}"
    return "🎟 попытка" if tries > 0 else "пусто"


def prize_name(videos: int, tries: int = 0, discount: int = 0, coupon: bool = False) -> str:
    if discount > 0:
        return t(COUPON if coupon else DISCOUNT, percent=discount)
    if videos > 0:
        return t("{count} видео", count=videos)
    if tries > 1:
        return t(TRIES, count=tries)
    return t(TRY) if tries > 0 else t(EMPTY)


def prize_label(
    videos: int,
    title: str | None = None,
    titles: Mapping[str, str] | None = None,
    tries: int = 0,
    discount: int = 0,
    coupon: bool = False,
) -> str:
    """The prize's name for the current language: the owner's own name when there is one (in
    this language, else English, else the Russian original), otherwise the default."""
    if not title:
        return prize_name(videos, tries, discount, coupon)
    for code in chain(current()):
        found = (titles or {}).get(code)
        if found:
            return found
    return title


def label_of(prize: GamePrize) -> str:
    discount = prize.discount_pct or 0
    return prize_label(
        prize.videos_count, prize.title, prize.titles, prize.tries_count, discount, prize.coupon
    )


async def prize_value_cents(uow: Uow, videos: int) -> int:
    """The prize at the price of «🎬 Купить видео»: it only sets how a prize looks in the Mini App.
    A try has no price in the shop: it is 0, like an empty prize."""
    return videos * await uow.settings.get_int("video_price_cents")


async def prize_value_stars(uow: Uow, videos: int) -> int:
    """The prize in Telegram Stars, by the rule of the bot's own prices (game_discount_offer.py
    `deal_of`): the price of a video in Stars × videos. 0 when there is no Stars price: the Mini App
    shows the dollars of `prize_value_cents` then."""
    stars = await uow.settings.get_int("video_price_stars")
    return videos * stars if stars > 0 else 0
