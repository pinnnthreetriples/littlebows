"""The blurred pieces of the archive's videos (db/models/video_peek.py)."""

from datetime import datetime

from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.db.models.videos import VideoLink

TRIES = 3  # a video that failed this often is left without a piece


class VideoPeekRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get(self, link_id: int) -> VideoPeek | None:
        return await self.session.get(VideoPeek, link_id)

    async def next_link(self, now: datetime) -> VideoLink | None:
        """The next active video to cut: one never tried first (the newest of them), then one
        that failed and whose wait is over."""
        retry = and_(
            VideoPeek.state == "failed", VideoPeek.attempts < TRIES, VideoPeek.next_at <= now
        )
        stmt = (
            select(VideoLink)
            .outerjoin(VideoPeek, VideoPeek.link_id == VideoLink.id)
            .where(VideoLink.active, or_(VideoPeek.link_id.is_(None), retry))
            .order_by(VideoPeek.link_id.is_not(None), VideoLink.id.desc())
            .limit(1)
        )
        return await self.session.scalar(stmt)

    async def keep(self, link_id: int) -> VideoPeek:
        """The video's row, made (and added to the session) when it has none yet."""
        row = await self.get(link_id)
        if row is None:
            row = VideoPeek(link_id=link_id, state="failed", attempts=0, error="")
            self.session.add(row)
        return row
