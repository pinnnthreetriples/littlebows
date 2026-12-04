from datetime import datetime

from sqlalchemy import func, select, update
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import Order, User
from shop_bot.db.models.video_starter import VideoStarterItem, VideoStarterPlan
from shop_bot.db.models.videos import VideoIssue, VideoLink
from shop_bot.repos.video_aliases import normalize, remember, targets
from shop_bot.repos.video_capture import CaptureResult, capture, capture_post
from shop_bot.repos.video_channel_sources import classify_sources
from shop_bot.repos.video_discord import capture as capture_discord
from shop_bot.repos.video_discord import retire
from shop_bot.repos.video_history import received
from shop_bot.repos.video_removal import protect_starter_items
from shop_bot.repos.video_roles import PremiumRemovalBlocked, ordinary, premium
from shop_bot.services.channel_posts import ChannelVideo
from shop_bot.services.discord_archive import DiscordVideo
from shop_bot.services.identity import Platform, platform_of


class VideoRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def capture(self, post: ChannelVideo) -> bool:
        return await capture(self.session, post)

    async def capture_post(self, post: ChannelVideo) -> CaptureResult:
        return await capture_post(self.session, post)

    async def capture_discord(self, video: DiscordVideo) -> bool:
        return await capture_discord(self.session, video)

    async def retire_discord(self, channel_id: int, message_ids: list[int]) -> int:
        return await retire(self.session, channel_id, message_ids)

    async def get(self, link_id: int) -> VideoLink | None:
        return await self.session.get(VideoLink, link_id)

    async def count(self, user_id: int | None = None, platform: Platform | None = None) -> int:
        """Videos on sale for `platform`: by default the messenger of `user_id`, Telegram for
        nobody in particular."""
        platform = platform or (platform_of(user_id) if user_id is not None else "tg")
        stmt = (
            select(func.count())
            .select_from(VideoLink)
            .where(VideoLink.active.is_(True), ordinary(platform))
        )
        if user_id is not None:
            stmt = stmt.where(VideoLink.id.not_in(_pending_starter_ids(user_id)))
        return int(await self.session.scalar(stmt) or 0)

    async def premium_count(self) -> int:
        """Active premium videos: counted apart from every ordinary pool."""
        stmt = (
            select(func.count()).select_from(VideoLink).where(VideoLink.active.is_(True), premium())
        )
        return int(await self.session.scalar(stmt) or 0)

    async def uncached_posts(self) -> int:
        stmt = (
            select(func.count())
            .select_from(VideoLink)
            .where(
                VideoLink.active.is_(True),
                VideoLink.file_id.is_(None),
                VideoLink.url.like("%://t.me/%"),
            )
        )
        return int(await self.session.scalar(stmt) or 0)

    async def add_links(self, urls: list[str]) -> int:
        """Adds the links the archive does not have yet; returns how many were new."""
        await self.session.execute(update(User).where(User.id == 0).values(id=User.id))
        added = 0
        unique = list(dict.fromkeys(normalize(url) for url in urls))
        for offset in range(0, len(unique), 250):
            batch = unique[offset : offset + 250]
            known = await targets(self.session, batch)
            missing = [url for url in batch if url not in known]
            if missing:
                result = await self.session.execute(
                    insert(VideoLink)
                    .values([dict(url=url, active=True) for url in missing])
                    .on_conflict_do_nothing(index_elements=[VideoLink.url])
                )
                added += int(getattr(result, "rowcount", 0) or 0)
                known = await targets(self.session, batch)
            await remember(self.session, {url: link.id for url, link in known.items()})
            result = await self.session.execute(
                update(VideoLink)
                .where(
                    VideoLink.id.in_({link.id for link in known.values()}),
                    VideoLink.active.is_(False),
                )
                .values(active=True)
            )
            added += int(getattr(result, "rowcount", 0) or 0)
        await classify_sources(self.session, unique)
        return added

    async def cloud_paths(self) -> set[str]:
        """The Mail.ru Cloud files that already have a link in the archive."""
        stmt = select(VideoLink.cloud_path).where(VideoLink.cloud_path.is_not(None))
        return {path for path in await self.session.scalars(stmt) if path}

    async def add_cloud(self, path: str, url: str) -> bool:
        """The link of a Cloud file; True when it is new. A link added by hand earlier is not
        added twice, it just learns where its file is."""
        link = await self.session.scalar(select(VideoLink).where(VideoLink.url == url))
        if link is not None:
            link.cloud_path = link.cloud_path or path
            return False
        self.session.add(VideoLink(url=url[:512], cloud_path=path))
        await self.session.flush()
        return True

    async def remove_links(self, urls: list[str]) -> int:
        # Share the SQLite writer lock with offer edits and personal plan reservations.
        await self.session.execute(update(User).where(User.id == 0).values(id=User.id))
        known = await targets(self.session, urls)
        link_ids = {link.id for link in known.values()}
        held = select(func.count()).select_from(VideoLink)
        held = held.where(VideoLink.id.in_(link_ids), VideoLink.active.is_(True), premium())
        if count := int(await self.session.scalar(held) or 0):
            raise PremiumRemovalBlocked(count)
        await protect_starter_items(self.session, link_ids)
        result = await self.session.execute(
            update(VideoLink)
            .where(
                VideoLink.id.in_(link_ids),
                VideoLink.active.is_(True),
            )
            .values(active=False)
        )
        return int(getattr(result, "rowcount", 0) or 0)

    async def pick(
        self, user_id: int, count: int, platform: Platform | None = None
    ) -> list[VideoLink]:
        """`count` videos for the buyer: random ones they never got; when the archive runs
        short, the ones they got longest ago. Only videos their messenger can deliver."""
        platform = platform or platform_of(user_id)
        # Take SQLite's writer lock before reading history, including across bot processes.
        await self.session.execute(update(User).where(User.id == user_id).values(id=User.id))
        had = select(VideoIssue.link_id).where(VideoIssue.user_id == user_id)
        fresh = (
            select(VideoLink)
            .where(
                VideoLink.active.is_(True),
                ordinary(platform),
                VideoLink.id.not_in(had),
                VideoLink.id.not_in(_pending_starter_ids(user_id)),
            )
            .order_by(func.random())
        )
        picked = list((await self.session.scalars(fresh.limit(count))).all())
        if len(picked) < count:
            last = func.max(VideoIssue.id).label("last")
            seen = (
                select(VideoIssue.link_id, last)
                .where(VideoIssue.user_id == user_id)
                .group_by(VideoIssue.link_id)
                .subquery()
            )
            again = (
                select(VideoLink)
                .join(seen, seen.c.link_id == VideoLink.id)
                .where(
                    VideoLink.active.is_(True),
                    ordinary(platform),
                    VideoLink.id.not_in(_pending_starter_ids(user_id)),
                )
                .order_by(seen.c.last)
            )
            picked += (await self.session.scalars(again.limit(count - len(picked)))).all()
        return picked

    async def issue(self, user_id: int, order_id: int | None, links: list[VideoLink]) -> None:
        self.session.add_all(
            VideoIssue(user_id=user_id, link_id=link.id, order_id=order_id) for link in links
        )
        await self.session.flush()

    async def sold(self) -> tuple[int, int]:
        """(orders, revenue in cents) of «🎬 Купить видео», refunds excluded."""
        stmt = select(func.count(), func.coalesce(func.sum(Order.total_cents), 0)).where(
            Order.source == "video", Order.status != "cancelled"
        )
        orders, revenue = (await self.session.execute(stmt)).one()
        return int(orders), int(revenue)

    async def issued_count(self, user_id: int) -> int:
        stmt = (
            select(func.count())
            .select_from(VideoIssue)
            .where(
                VideoIssue.user_id == user_id,
                received(),
            )
        )
        return int(await self.session.scalar(stmt) or 0)

    async def issued(self, user_id: int) -> list[tuple[str, datetime]]:
        """Every link the user got (bought or won), newest first, with the time they got it."""
        stmt = (
            select(VideoLink.url, VideoIssue.created_at)
            .join(VideoIssue, VideoIssue.link_id == VideoLink.id)
            .where(VideoIssue.user_id == user_id, received())
            .order_by(VideoIssue.id.desc())
        )
        return [(url, at) for url, at in (await self.session.execute(stmt)).all()]


def _pending_starter_ids(user_id: int):
    return (
        select(VideoStarterItem.link_id)
        .join(VideoStarterPlan)
        .where(
            VideoStarterItem.user_id == user_id,
            VideoStarterItem.position >= VideoStarterPlan.next_position,
        )
    )
