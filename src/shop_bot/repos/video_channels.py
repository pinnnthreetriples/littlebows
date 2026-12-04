"""Atomic channel configuration and role changes, preserving frozen per-user sequences."""

from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import User
from shop_bot.db.models.video_starter import VideoStarterSlot
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.settings import SettingsRepo
from shop_bot.repos.video_aliases import from_channel
from shop_bot.repos.video_channel_sources import (
    KEYS,
    ROLE_KEYS,
    ArchiveSourceRequired,
    PremiumHolding,
    PremiumVideosInChannel,
    PromotionRequired,
    conflicts,
    locked_sources,
    premium_holding,
    premium_in,
    promotion_preview,
    route,
)
from shop_bot.repos.video_roles import assign, regular
from shop_bot.repos.video_source_bindings import bind_channel
from shop_bot.repos.video_starter import CHANNEL, ENABLED
from shop_bot.services.channel_posts import CHANNEL_KEY, PREMIUM_CHANNEL


def _checked(
    others: list[str], sources: dict[str, str], expected: dict[str, tuple[str, str]] | None
) -> tuple[dict[str, str], dict[str, str]] | None:
    """(saved, resolved) settings of the other roles, or None when they changed after the admin
    looked: the caller resolved `@name` values over the network, so the check is repeated here."""
    saved = {key: sources.get(key, "") for key in others}
    if expected is None:
        return saved, saved
    if any(saved[key] != expected[key][0] for key in others):
        return None
    return saved, {key: expected[key][1] for key in others}


class VideoChannelsRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def bind(self, channel: str, usernames: set[str]) -> None:
        if usernames:
            await bind_channel(self.session, channel, usernames)

    async def route(self, chat_id: int, username: str | None) -> str | None:
        """The role of the channel a post came from, or None for a channel nobody connected."""
        return await route(self.session, chat_id, username)

    async def has_premium(self, channel: str) -> bool:
        """Whether a channel already holds premium videos, so it cannot be a main or beginners' one."""
        return bool(channel) and bool(await premium_in(self.session, channel))

    async def premium_holding(self) -> PremiumHolding:
        channel = await SettingsRepo(self.session).get(PREMIUM_CHANNEL, fresh=True)
        return await premium_holding(self.session, channel)

    def _telegram_archive(self):
        """Active videos of the ordinary archive that are posts of some Telegram channel."""
        return (VideoLink.active.is_(True), regular(), VideoLink.url.like("%://t.me/%"))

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

    async def _roles(self, sources: dict[str, str]) -> None:
        await assign(self.session, *(sources.get(key, "") for key in ROLE_KEYS.values()))

    async def _reset_offer(self) -> None:
        await SettingsRepo(self.session).set(ENABLED, "0")
        await self.session.execute(delete(VideoStarterSlot))

    async def configure(
        self,
        key: str,
        channel: str,
        *,
        usernames: set[str] | None = None,
        expected_others: dict[str, tuple[str, str]] | None = None,
        confirm: bool = False,
    ) -> bool:
        """Connects `channel` ('' disconnects) as the source of the role behind `key`.

        `expected_others` maps each other role's setting to the (saved, resolved) pair the admin
        was shown; False means the channels may not be told apart or the settings moved."""
        if key not in KEYS:
            return False
        sources = await locked_sources(self.session)
        others = [other for other in KEYS if other != key]
        checked = _checked(others, sources, expected_others)
        if checked is None:
            return False
        saved, resolved = checked
        if channel and conflicts(channel, list(resolved.values())):
            return False
        ordinary = None
        if key == CHANNEL and channel and not sources.get(CHANNEL_KEY):
            ordinary = await self._ordinary_count()
        async with self.session.begin_nested():
            await self.bind(channel, usernames or set())
            for other in others:
                if saved[other].startswith("@") and resolved[other] != saved[other]:
                    await self.bind(resolved[other], {saved[other]})
                    await SettingsRepo(self.session).set(other, resolved[other])
                    sources[other] = resolved[other]
            await self._save(key, channel, sources, ordinary, confirm)
        return True

    async def _ordinary_count(self) -> int:
        count = (
            select(func.count()).select_from(VideoLink).where(VideoLink.active.is_(True), regular())
        )
        return int(await self.session.scalar(count) or 0)

    async def _guard_premium(self, key: str, channel: str, confirm: bool) -> None:
        if not channel:
            return
        if key != PREMIUM_CHANNEL:
            if await premium_in(self.session, channel):
                raise PremiumVideosInChannel
        elif not confirm:
            promotable, blocked = await promotion_preview(self.session, channel)
            if promotable or blocked:
                raise PromotionRequired(channel, promotable, blocked)

    async def _save(
        self,
        key: str,
        channel: str,
        sources: dict[str, str],
        ordinary: int | None,
        confirm: bool,
    ) -> None:
        if ordinary is not None:
            archived = select(VideoLink.id).where(
                VideoLink.active.is_(True), regular(), from_channel(channel)
            )
            if await self._ordinary_count() < ordinary or await self.session.scalar(
                select(archived.exists())
            ):
                raise ArchiveSourceRequired
        await self._guard_premium(key, channel, confirm)
        if key == CHANNEL and channel != sources.get(CHANNEL, ""):
            await self._reset_offer()
        await SettingsRepo(self.session).set(key, channel)
        sources[key] = channel
        await self._roles(sources)

    async def swap(
        self,
        expected: tuple[str, str],
        resolved: tuple[str, str],
        *,
        usernames: tuple[set[str], set[str]] | None = None,
    ) -> bool:
        sources = await locked_sources(self.session)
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
        await self._roles({**sources, CHANNEL_KEY: resolved[1], CHANNEL: resolved[0]})
        return True
