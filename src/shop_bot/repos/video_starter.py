"""Starter inventory is isolated even while the offer is switched off."""

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import Order, User
from shop_bot.db.models.video_starter import VideoStarterItem, VideoStarterPlan, VideoStarterSlot
from shop_bot.db.models.videos import VideoAlias, VideoLink
from shop_bot.repos.settings import SettingsRepo
from shop_bot.repos.video_aliases import targets

CHANNEL = "video_starter_channel"
ENABLED = "video_starter_enabled"
COUNT = "video_starter_count"


async def isolate_sources(session: AsyncSession, urls: list[str]) -> None:
    channel = await SettingsRepo(session).get(CHANNEL)
    if not channel:
        return
    prefix = f"https://t.me/c/{channel.removeprefix('-100')}/"
    sources = [url for url in urls if url.startswith(prefix)]
    known = await targets(session, sources) if sources else {}
    if known:
        await session.execute(
            update(VideoLink)
            .where(VideoLink.id.in_({v.id for v in known.values()}))
            .values(starter_only=True)
        )


class VideoStarterRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def lock(self, user_id: int) -> None:
        await self.session.execute(update(User).where(User.id == user_id).values(id=User.id))

    async def sequence(self) -> list[VideoLink]:
        stmt = select(VideoLink).join(VideoStarterSlot).order_by(VideoStarterSlot.position)
        return list(await self.session.scalars(stmt))

    async def set_sequence(self, links: list[VideoLink]) -> None:
        await self.session.execute(delete(VideoStarterSlot))
        self.session.add_all(
            VideoStarterSlot(position=n, link_id=link.id) for n, link in enumerate(links)
        )
        await self.session.flush()

    async def inventory(self) -> list[VideoLink]:
        channel = await SettingsRepo(self.session).get(CHANNEL)
        if not channel:
            return []
        prefix = f"https://t.me/c/{channel.removeprefix('-100')}/%"
        aliases = select(VideoAlias.link_id).where(VideoAlias.url.like(prefix))
        stmt = (
            select(VideoLink)
            .where(
                VideoLink.starter_only.is_(True),
                (VideoLink.url.like(prefix) | VideoLink.id.in_(aliases)),
            )
            .order_by(VideoLink.id)
        )
        return list(await self.session.scalars(stmt))

    async def resolve(self, urls: list[str]) -> list[VideoLink]:
        known = await targets(self.session, urls)
        return [known[url] for url in urls if url in known]

    async def isolate_channel(self, channel: str) -> None:
        if not channel:
            return
        prefix = f"https://t.me/c/{channel.removeprefix('-100')}/%"
        aliases = select(VideoAlias.link_id).where(VideoAlias.url.like(prefix))
        await self.session.execute(
            update(VideoLink)
            .where(VideoLink.url.like(prefix) | VideoLink.id.in_(aliases))
            .values(starter_only=True)
        )

    async def candidate(self, user_id: int) -> tuple[list[VideoLink], int]:
        """A frozen plan, or today's settings for a buyer who has never bought videos."""
        plan = await self.session.get(VideoStarterPlan, user_id, populate_existing=True)
        if plan is not None:
            stmt = (
                select(VideoLink)
                .join(VideoStarterItem)
                .where(
                    VideoStarterItem.user_id == user_id,
                    VideoStarterItem.position >= plan.next_position,
                )
                .order_by(VideoStarterItem.position)
            )
            links = list(await self.session.scalars(stmt))
            position = (
                plan.next_position if len(links) == plan.target_count - plan.next_position else -1
            )
            return links, position
        purchased = await self.session.scalar(
            select(Order.id).where(Order.user_id == user_id, Order.source == "video").limit(1)
        )
        settings = SettingsRepo(self.session)
        if purchased is not None or not await settings.get_bool(ENABLED):
            return [], 0
        count = await settings.get_int(COUNT)
        links = (await self.sequence())[:count]
        if count < 1 or len(links) < count:
            # Keep a missing slot visible to availability checks; never fall back to random.
            return [], -1
        return links, 0

    async def freeze(self, user_id: int) -> None:
        if await self.session.get(VideoStarterPlan, user_id) is not None:
            return
        links, position = await self.candidate(user_id)
        target = (
            len(links) if position >= 0 else max(1, await SettingsRepo(self.session).get_int(COUNT))
        )
        await self.reserve(user_id, links, 0, target_count=target)

    async def reserve(
        self,
        user_id: int,
        links: list[VideoLink],
        consumed: int,
        *,
        target_count: int | None = None,
    ) -> None:
        plan = await self.session.get(VideoStarterPlan, user_id, populate_existing=True)
        if plan is None:
            if not links and target_count is None:
                return
            plan = VideoStarterPlan(
                user_id=user_id,
                next_position=0,
                target_count=len(links) if target_count is None else target_count,
            )
            self.session.add(plan)
            await self.session.flush()
            self.session.add_all(
                VideoStarterItem(user_id=user_id, position=n, link_id=link.id)
                for n, link in enumerate(links)
            )
        plan.next_position += consumed
        await self.session.flush()
