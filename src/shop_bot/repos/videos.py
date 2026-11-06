from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import Order, TopUp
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

    async def take_paid(self, topup_id: int) -> int:
        """The videos a credited invoice pays for, exactly once: the first caller gets them."""
        count = await self.session.scalar(select(TopUp.videos).where(TopUp.id == topup_id))
        stmt = update(TopUp).where(TopUp.id == topup_id, TopUp.videos.is_not(None))
        result = await self.session.execute(stmt.values(videos=None))
        return int(count or 0) if getattr(result, "rowcount", 0) == 1 else 0

    async def sold(self) -> tuple[int, int]:
        """(orders, revenue in cents) of «🎬 Купить видео», refunds excluded."""
        stmt = select(func.count(), func.coalesce(func.sum(Order.total_cents), 0)).where(
            Order.source == "video", Order.status != "cancelled"
        )
        orders, revenue = (await self.session.execute(stmt)).one()
        return int(orders), int(revenue)

    async def bought(self, user_id: int, limit: int, offset: int) -> list[str]:
        """The links the buyer got, newest first."""
        stmt = (
            select(VideoLink.url)
            .join(VideoIssue, VideoIssue.link_id == VideoLink.id)
            .where(VideoIssue.user_id == user_id)
            .order_by(VideoIssue.id.desc())
            .limit(limit)
            .offset(offset)
        )
        return list((await self.session.scalars(stmt)).all())

    async def bought_count(self, user_id: int) -> int:
        stmt = select(func.count()).where(VideoIssue.user_id == user_id)
        return int(await self.session.scalar(stmt) or 0)
