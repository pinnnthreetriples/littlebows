"""What a Discord view receives, and what the client shares between interactions."""

from collections.abc import Awaitable
from dataclasses import dataclass
from typing import Protocol

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.discord import DiscordUser
from shop_bot.repos.uow import Uow


class PhotoSource(Protocol):
    """Turns a Telegram file_id into a local file a Discord message can carry."""

    def photo_url(self, file_id: str) -> Awaitable[str | None]: ...


@dataclass
class Ctx:
    """One view call. The reply is composed in `lang` (screen_for already made it the current
    language); `arg` is the number of the pressed `sys:` button (the modal's `arg` in a submit)."""

    uow: Uow
    user: DiscordUser
    arg: int
    lang: str
    locale: str | None  # the Discord client's language, e.g. "en-US"
    config: Settings | None = None
    # What a button carries besides a number (the admin panel's `a:users:card:5:1:`).
    payload: str = ""


@dataclass(frozen=True)
class Env:
    """The client-wide pieces handlers need besides one interaction."""

    sessionmaker: async_sessionmaker
    config: Settings | None = None
    photos: PhotoSource | None = None
