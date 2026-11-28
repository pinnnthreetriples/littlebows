"""«📂МОЙ АРХИВ📂»: received video references and purchased external links.

A source is a function that lists the user's links; the archive merges all of them, newest first.
Videos (bought, or won in the games) are the first one, with internal Telegram sources hidden.
Another kind of link, such as the archive
a full-access tariff sells, joins by appending its own source to SOURCES."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime

from shop_bot.repos.uow import Uow
from shop_bot.repos.video_archive import items
from shop_bot.services.channel_posts import is_telegram_url
from shop_bot.services.discord_archive import parse_jump
from shop_bot.services.i18n import mark
from shop_bot.services.tariffs import purchase_name


@dataclass(frozen=True)
class Entry:
    url: str
    at: datetime  # when the user got it
    title: str = ""  # what it is, when the link alone does not say (a tariff's name)
    issue_id: int | None = None  # Telegram media is opened through an owner-checked bot link


COUNT = mark("Видео получено: {count}")
EMPTY = mark("У тебя пока нет личного архива. Купи первое видео — и он создастся автоматически.")
VIDEO = mark("🎬 Видео №{number}")


def line(entry: Entry) -> str:
    """A link of the archive as text: «💎 title: url», or the bare url."""
    return f"💎 {entry.title}: {entry.url}" if entry.title else entry.url


Source = Callable[[Uow, int], Awaitable[list[Entry]]]


async def _videos(uow: Uow, user_id: int) -> list[Entry]:
    return [
        Entry("", video.at, issue_id=video.issue_id)
        if video.file_id or is_telegram_url(video.url) or parse_jump(video.url)
        else Entry(video.url, video.at)
        for video in await items(uow.session, user_id)
    ]


async def _tariffs(uow: Uow, user_id: int) -> list[Entry]:
    """The links of the tariffs the user bought; a tariff bought twice is listed once."""
    found: dict[str, Entry] = {}
    for purchase in reversed(await uow.tariffs.purchases_of(user_id)):  # oldest first
        found.setdefault(
            purchase.url,
            Entry(purchase.url, purchase.created_at, await purchase_name(uow, purchase)),
        )
    return list(found.values())


SOURCES: list[Source] = [_videos, _tariffs]


async def entries(uow: Uow, user_id: int) -> list[Entry]:
    """Newest first; links got at the same moment keep their source's order."""
    found = [entry for source in SOURCES for entry in await source(uow, user_id)]
    return sorted(found, key=lambda entry: entry.at, reverse=True)
