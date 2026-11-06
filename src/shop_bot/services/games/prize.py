"""What a game prize is called and is worth: a number of videos from the shop's video archive.

A prize has the owner's own name (`title`, Russian) translated into every language (`titles`,
by services/auto_translate.py), or none: then it is «Пусто» / «N видео»."""

from collections.abc import Mapping

from shop_bot.db.models.games import GamePrize
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import chain, current, mark, t

EMPTY = mark("Пусто")


def prize_name(videos: int) -> str:
    return t(EMPTY) if videos <= 0 else t("{count} видео", count=videos)


def prize_label(
    videos: int, title: str | None = None, titles: Mapping[str, str] | None = None
) -> str:
    """The prize's name for the current language: the owner's own name when there is one (in
    this language, else English, else the Russian original), otherwise the default."""
    if not title:
        return prize_name(videos)
    for code in chain(current()):
        found = (titles or {}).get(code)
        if found:
            return found
    return title


def label_of(prize: GamePrize) -> str:
    return prize_label(prize.videos_count, prize.title, prize.titles)


async def prize_value_cents(uow: Uow, videos: int) -> int:
    """The prize at the price of «🎬 Купить видео»: it only sets how a prize looks in the Mini App."""
    return videos * await uow.settings.get_int("video_price_cents")
