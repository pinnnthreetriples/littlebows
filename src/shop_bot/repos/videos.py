from datetime import datetime

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import Order
from shop_bot.db.models.videos import VideoIssue, VideoLink


class VideoRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def count(self) -> int:
        return int(await self.session.scalar(select(func.count()).select_from(VideoLink)) or 0)

    async def add_links(self, urls: list[str]) -> int:
        """Adds the links the archive does not have yet; returns how many were new."""
        known = set(
            await self.session.scalars(select(VideoLink.url).where(VideoLink.url.in_(urls)))
        )
        new = [url for url in dict.fromkeys(urls) if url not in known]
        self.session.add_all(VideoLink(url=url) for url in new)
        await self.session.flush()
        return len(new)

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
        result = await self.session.execute(delete(VideoLink).where(VideoLink.url.in_(urls)))
        return int(getattr(result, "rowcount", 0) or 0)

    async def pick(self, user_id: int, count: int) -> list[VideoLink]:
        """`count` videos for the buyer: first the ones they never got, oldest first; when the
        archive runs short, the ones they got longest ago."""
        had = select(VideoIssue.link_id).where(VideoIssue.user_id == user_id)
        fresh = select(VideoLink).where(VideoLink.id.not_in(had)).order_by(VideoLink.id)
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
                select(VideoLink).join(seen, seen.c.link_id == VideoLink.id).order_by(seen.c.last)
            )
            picked += (await self.session.scalars(again.limit(count - len(picked)))).all()
        return picked

    async def issue(self, user_id: int, order_id: int, links: list[VideoLink]) -> None:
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
        stmt = select(func.count()).select_from(VideoIssue).where(VideoIssue.user_id == user_id)
        return int(await self.session.scalar(stmt) or 0)

    async def issued(self, user_id: int) -> list[tuple[str, datetime]]:
        """Every link the user got (bought or won), newest first, with the time they got it."""
        stmt = (
            select(VideoLink.url, VideoIssue.created_at)
            .join(VideoIssue, VideoIssue.link_id == VideoLink.id)
            .where(VideoIssue.user_id == user_id)
            .order_by(VideoIssue.id.desc())
        )
        return [(url, at) for url, at in (await self.session.execute(stmt)).all()]
