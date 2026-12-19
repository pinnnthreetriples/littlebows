"""The blurred pieces of the archive's videos (db/models/video_peek.py)."""

from datetime import datetime

from sqlalchemy import and_, func, or_, select, update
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

    async def tokens(self, link_ids: list[int]) -> dict[int, str]:
        """The names of the made pieces of these videos, by video."""
        stmt = select(VideoPeek.link_id, VideoPeek.token).where(
            VideoPeek.link_id.in_(link_ids), VideoPeek.state == "ready"
        )
        return {
            link_id: token for link_id, token in (await self.session.execute(stmt)).all() if token
        }

    async def some_ready(self, limit: int) -> list[str]:
        """Up to `limit` made pieces' tokens in a random order (the owner's practice)."""
        stmt = (
            select(VideoPeek.token)
            .where(VideoPeek.state == "ready", VideoPeek.token.is_not(None))
            .order_by(func.random())
            .limit(limit)
        )
        return [t for t in (await self.session.scalars(stmt)).all() if t]

    async def shown(self, token: str) -> bool:
        """The piece of this name is made and not taken away."""
        stmt = select(VideoPeek.link_id).where(VideoPeek.token == token, VideoPeek.state == "ready")
        return await self.session.scalar(stmt) is not None

    async def keep(self, link_id: int) -> VideoPeek:
        """The video's row, made (and added to the session) when it has none yet."""
        row = await self.get(link_id)
        if row is None:
            row = VideoPeek(link_id=link_id, state="failed", attempts=0, error="")
            self.session.add(row)
        return row

    async def state_now(self, link_id: int) -> str | None:
        """The video's state as the database holds it, not this session's unsaved change."""
        with self.session.no_autoflush:
            stmt = select(VideoPeek.state).where(VideoPeek.link_id == link_id)
            return await self.session.scalar(stmt)

    async def drop(self, row: VideoPeek) -> None:
        await self.session.delete(row)
        await self.session.flush()  # a `get` after it finds no row

    async def retry_big(self, now: datetime) -> int:
        """The videos left without a piece for their size go back into the queue (our own Bot API
        server fetches up to 2 GB); how many."""
        stmt = (
            update(VideoPeek)
            .where(VideoPeek.state == "big")
            .values(state="failed", attempts=0, next_at=now, error="")
        )
        result = await self.session.execute(stmt)
        return getattr(result, "rowcount", 0) or 0

    async def counts(self) -> dict[str, int]:
        """How many videos are in each state (db/models/video_peek.py STATES)."""
        stmt = select(VideoPeek.state, func.count()).group_by(VideoPeek.state)
        return {state: n for state, n in (await self.session.execute(stmt)).all()}
