"""Atomic channel configuration and role changes, preserving frozen per-user sequences."""

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.content import Setting
from shop_bot.db.models.shop import User
from shop_bot.db.models.video_starter import VideoStarterSlot
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.settings import SettingsRepo
from shop_bot.repos.video_aliases import from_channel
from shop_bot.repos.video_source_bindings import bind_channel
from shop_bot.repos.video_starter import CHANNEL, ENABLED
from shop_bot.services.channel_posts import CHANNEL_KEY


class VideoChannelsRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def bind(self, channel: str, usernames: set[str]) -> None:
        for username in usernames:
            await bind_channel(self.session, channel, username)

    async def _locked_sources(self) -> dict[str, str]:
        await self.session.execute(update(User).where(User.id == 0).values(id=User.id))
        rows = await self.session.scalars(
            select(Setting)
            .where(Setting.key.in_((CHANNEL_KEY, CHANNEL)))
            .execution_options(populate_existing=True)
        )
        return {row.key: row.value for row in rows}

    async def accepts(self, chat_id: int, username: str | None) -> bool:
        sources = await self._locked_sources()
        references = (str(chat_id), str(chat_id).removeprefix("-100"), f"@{username}".lower())
        return any(value and value.lower() in references for value in sources.values())

    async def _roles(self, main: str, starter: str) -> None:
        if main:
            await self.session.execute(
                update(VideoLink).where(from_channel(main)).values(starter_only=False)
            )
        if starter:
            await self.session.execute(
                update(VideoLink).where(from_channel(starter)).values(starter_only=True)
            )

    async def _reset_offer(self) -> None:
        await SettingsRepo(self.session).set(ENABLED, "0")
        await self.session.execute(delete(VideoStarterSlot))

    async def configure(self, key: str, channel: str, *, usernames: set[str] | None = None) -> bool:
        if key not in (CHANNEL_KEY, CHANNEL):
            return False
        sources = await self._locked_sources()
        other = CHANNEL if key == CHANNEL_KEY else CHANNEL_KEY
        saved = sources.get(other, "")
        if channel and saved and channel.removeprefix("-100") == saved.removeprefix("-100"):
            return False
        await self.bind(channel, usernames or set())
        if key == CHANNEL and channel != sources.get(CHANNEL, ""):
            await self._reset_offer()
        await SettingsRepo(self.session).set(key, channel)
        sources[key] = channel
        await self._roles(sources.get(CHANNEL_KEY, ""), sources.get(CHANNEL, ""))
        return True

    async def swap(
        self,
        expected: tuple[str, str],
        resolved: tuple[str, str],
        *,
        usernames: tuple[set[str], set[str]] | None = None,
    ) -> bool:
        sources = await self._locked_sources()
        current = (sources.get(CHANNEL_KEY, ""), sources.get(CHANNEL, ""))
        if current != expected or not all(resolved) or resolved[0] == resolved[1]:
            return False
        if usernames is not None:
            for channel, names in zip(resolved, usernames, strict=True):
                await self.bind(channel, names)
        settings = SettingsRepo(self.session)
        await settings.set(CHANNEL_KEY, resolved[1])
        await settings.set(CHANNEL, resolved[0])
        await self._reset_offer()
        await self._roles(resolved[1], resolved[0])
        return True
