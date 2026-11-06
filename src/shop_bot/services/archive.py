"""«📂МОЙ АРХИВ📂»: every link the user ever got, wherever it came from.

A source is a function that lists the user's links; the archive merges all of them, newest first.
Videos (bought, or won in the games) are the first one. Another kind of link, such as the archive
a full-access tariff sells, joins by appending its own source to SOURCES."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime

from shop_bot.repos.uow import Uow


@dataclass(frozen=True)
class Entry:
    url: str
    at: datetime  # when the user got it


Source = Callable[[Uow, int], Awaitable[list[Entry]]]


async def _videos(uow: Uow, user_id: int) -> list[Entry]:
    return [Entry(url, at) for url, at in await uow.videos.issued(user_id)]


SOURCES: list[Source] = [_videos]


async def entries(uow: Uow, user_id: int) -> list[Entry]:
    """Newest first; links got at the same moment keep their source's order."""
    found = [entry for source in SOURCES for entry in await source(uow, user_id)]
    return sorted(found, key=lambda entry: entry.at, reverse=True)
