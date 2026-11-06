"""What a game prize is called and is worth: a number of videos from the shop's video archive."""

from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import mark, t

EMPTY = mark("Пусто")


def prize_name(videos: int) -> str:
    return t(EMPTY) if videos <= 0 else t("{count} видео", count=videos)


async def prize_value_cents(uow: Uow, videos: int) -> int:
    """The prize at the price of «🎬 Купить видео»: it only sets how a prize looks in the Mini App."""
    return videos * await uow.settings.get_int("video_price_cents")
