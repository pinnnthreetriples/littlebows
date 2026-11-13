"""Atomic channel configuration and role changes, preserving frozen per-user sequences."""

from sqlalchemy import delete, func, select, update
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


class ArchiveSourceRequired(ValueError):
    """An unconfigured ordinary archive must not silently become starter-only."""


class VideoChannelsRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def bind(self, channel: str, usernames: set[str]) -> None:
        if usernames:
            await bind_channel(self.session, channel, usernames)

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

    def _telegram_archive(self):
        """Active videos of the ordinary archive that are posts of some Telegram channel."""
        return (
            VideoLink.active.is_(True),
            VideoLink.starter_only.is_(False),
            VideoLink.url.like("%://t.me/%"),
        )

    async def archive_split(self, channel: str) -> tuple[int, int]:
        """(archive videos of this channel, archive videos of other Telegram channels)."""
        total = int(
            await self.session.scalar(
                select(func.count()).select_from(VideoLink).where(*self._telegram_archive())
            )
            or 0
        )
        if not channel:
            return 0, total
        own = int(
            await self.session.scalar(
                select(func.count())
                .select_from(VideoLink)
                .where(*self._telegram_archive(), from_channel(channel))
            )
            or 0
        )
        return own, total - own

    async def retire_others(self, channel: str) -> int:
        """Takes the posts of other Telegram channels out of the ordinary archive.

        Soft removal, like the archive screen: delivered videos stay with their owners, and
        videos reached by cloud or other links are left alone."""
        await self.session.execute(update(User).where(User.id == 0).values(id=User.id))
        rule = [*self._telegram_archive()]
        if channel:
            rule.append(~from_channel(channel))
        result = await self.session.execute(update(VideoLink).where(*rule).values(active=False))
        return int(getattr(result, "rowcount", 0) or 0)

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

    async def configure(
        self,
        key: str,
        channel: str,
        *,
        usernames: set[str] | None = None,
        expected_other: tuple[str, str] | None = None,
    ) -> bool:
        if key not in (CHANNEL_KEY, CHANNEL):
            return False
        sources = await self._locked_sources()
        other = CHANNEL if key == CHANNEL_KEY else CHANNEL_KEY
        saved = sources.get(other, "")
        if expected_other is not None and saved != expected_other[0]:
            return False
        resolved = expected_other[1] if expected_other is not None else saved
        if (
            channel
            and resolved
            and (
                resolved.startswith("@")
                or channel.removeprefix("-100") == resolved.removeprefix("-100")
            )
        ):
            return False
        ordinary = None
        if key == CHANNEL and channel and not sources.get(CHANNEL_KEY):
            ordinary = await self._ordinary_count()
        async with self.session.begin_nested():
            await self.bind(channel, usernames or set())
            if saved.startswith("@") and resolved != saved:
                await self.bind(resolved, {saved})
                await SettingsRepo(self.session).set(other, resolved)
                sources[other] = resolved
            await self._save(key, channel, sources, ordinary)
        return True

    async def _ordinary_count(self) -> int:
        count = (
            select(func.count())
            .select_from(VideoLink)
            .where(VideoLink.active.is_(True), VideoLink.starter_only.is_(False))
        )
        return int(await self.session.scalar(count) or 0)

    async def _save(
        self, key: str, channel: str, sources: dict[str, str], ordinary: int | None
    ) -> None:
        if ordinary is not None:
            archived = select(VideoLink.id).where(
                VideoLink.active.is_(True), VideoLink.starter_only.is_(False), from_channel(channel)
            )
            if await self._ordinary_count() < ordinary or await self.session.scalar(
                select(archived.exists())
            ):
                raise ArchiveSourceRequired
        if key == CHANNEL and channel != sources.get(CHANNEL, ""):
            await self._reset_offer()
        await SettingsRepo(self.session).set(key, channel)
        sources[key] = channel
        await self._roles(sources.get(CHANNEL_KEY, ""), sources.get(CHANNEL, ""))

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
