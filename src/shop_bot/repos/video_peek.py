"""The blurred pieces of the archive's videos (db/models/video_peek.py)."""

from datetime import datetime
from typing import Any

from sqlalchemy import and_, case, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.video_roles import premium, regular

TRIES = 3  # a video that failed this often is left without a piece
FILTERS = ("all", "auto", "manual", "missing", "off")
PieceRow = tuple[str, int | None, list[dict[str, Any]] | None]


class VideoPeekRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get(self, link_id: int) -> VideoPeek | None:
        return await self.session.get(VideoPeek, link_id)

    async def requeue_missing(self, tokens: set[str], now: datetime) -> int:
        """Repair lost automatic sheets only. Never override a concurrent manual edit."""
        rows = await self.session.execute(
            select(VideoPeek.link_id, VideoPeek.token)
            .join(VideoLink)
            .where(VideoLink.active, VideoPeek.state == "ready", VideoPeek.manual.is_(False))
        )
        missing = [i for i, token in rows if not token or token not in tokens]
        if not missing:
            return 0
        result = await self.session.execute(
            update(VideoPeek)
            .where(
                VideoPeek.link_id.in_(missing),
                VideoPeek.state == "ready",
                VideoPeek.manual.is_(False),
            )
            .values(state="failed", attempts=0, token=None, next_at=now, error="missing WebP")
        )
        return int(getattr(result, "rowcount", 0) or 0)

    async def next_link(self, now: datetime) -> VideoLink | None:
        """The next active video to cut: one never tried first (the newest of them), then one
        that failed and whose wait is over. Manual cuts are never queued."""
        retry = and_(
            VideoPeek.state == "failed",
            VideoPeek.manual.is_(False),
            VideoPeek.attempts < TRIES,
            VideoPeek.next_at <= now,
        )
        stmt = (
            select(VideoLink)
            .outerjoin(VideoPeek, VideoPeek.link_id == VideoLink.id)
            .where(VideoLink.active, or_(VideoPeek.link_id.is_(None), retry))
            .order_by(VideoPeek.link_id.is_not(None), VideoLink.id.desc())
            .limit(1)
        )
        return await self.session.scalar(stmt)

    async def pieces(self, link_ids: list[int]) -> dict[int, PieceRow]:
        """The made pieces' (token, frames, clips) by video id."""
        stmt = (
            select(VideoPeek.link_id, VideoPeek.token, VideoPeek.frames, VideoPeek.clips)
            .join(VideoLink)
            .where(
                VideoLink.active,
                ~premium(),
                VideoPeek.link_id.in_(link_ids),
                VideoPeek.state == "ready",
            )
        )
        return {
            link_id: (token, frames, clips)
            for link_id, token, frames, clips in (await self.session.execute(stmt)).all()
            if token
        }

    async def some_ready_pieces(
        self, limit: int, *, starter_ids: list[int] | None = None
    ) -> list[PieceRow]:
        """Sample the regular archive or just the remaining videos of a starter plan."""
        pool = regular() if starter_ids is None else VideoLink.id.in_(starter_ids)
        stmt = (
            select(VideoPeek.token, VideoPeek.frames, VideoPeek.clips)
            .join(VideoLink)
            .where(
                VideoLink.active,
                ~premium(),
                pool,
                VideoPeek.state == "ready",
                VideoPeek.token.is_not(None),
            )
            .order_by(func.random())
            .limit(limit)
        )
        return [
            (token, frames, clips)
            for token, frames, clips in (await self.session.execute(stmt)).all()
            if token
        ]

    async def shown(self, token: str) -> bool:
        """The piece of this name is made and not taken away."""
        stmt = (
            select(VideoPeek.link_id)
            .join(VideoLink)
            .where(
                VideoLink.active, ~premium(), VideoPeek.token == token, VideoPeek.state == "ready"
            )
        )
        return await self.session.scalar(stmt) is not None

    async def keep(self, link_id: int) -> VideoPeek:
        """The video's row, made (and added to the session) when it has none yet."""
        row = await self.get(link_id)
        if row is None:
            row = VideoPeek(link_id=link_id, state="failed", attempts=0, error="")
            self.session.add(row)
        return row

    async def commit_auto(
        self,
        link_id: int,
        *,
        state: str,
        token: str | None,
        file_id: str | None,
        size: int | None,
        error: str,
    ) -> bool:
        """Atomically writes a background cut, only if the owner has not made, asked for or taken away
        a piece meanwhile: the queue leaves its row «failed» while it works."""
        stmt = (
            update(VideoPeek)
            .where(
                VideoPeek.link_id == link_id,
                VideoPeek.state == "failed",
                VideoPeek.manual.is_(False),
            )
            .values(state=state, token=token, file_id=file_id, size=size, error=error)
        )
        result = await self.session.execute(stmt)
        return (getattr(result, "rowcount", 0) or 0) > 0

    async def remember_file(self, link_id: int, file_id: str, size: int | None) -> None:
        """The bot's own copy of the video, for a row that has none: the next cut needs no forward.
        A video without a row gets none (it would leave the queue)."""
        stmt = (
            update(VideoPeek)
            .where(VideoPeek.link_id == link_id, VideoPeek.file_id.is_(None))
            .values(file_id=file_id, size=size)
        )
        await self.session.execute(stmt)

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

    async def editor_ids(self, kind: str = "all") -> list[int]:
        """Active archive video ids matching `kind` (newest first) for the preview editor."""
        filters = {
            "manual": (VideoPeek.state == "ready", VideoPeek.manual.is_(True)),
            "auto": (VideoPeek.state == "ready", VideoPeek.manual.is_(False)),
            "off": (VideoPeek.state == "off",),
            "missing": (
                or_(VideoPeek.link_id.is_(None), VideoPeek.state.notin_(("ready", "off"))),
            ),
        }
        stmt = (
            select(VideoLink.id)
            .outerjoin(VideoPeek, VideoPeek.link_id == VideoLink.id)
            .where(VideoLink.active, *filters.get(kind, ()))
            .order_by(VideoLink.id.desc())
        )
        return list((await self.session.scalars(stmt)).all())

    async def editor_counts(self) -> dict[str, int]:
        """Summary counts across active archive videos for the preview editor."""
        ready_manual = case(
            (and_(VideoPeek.state == "ready", VideoPeek.manual.is_(True)), 1), else_=0
        )
        ready_auto = case(
            (and_(VideoPeek.state == "ready", VideoPeek.manual.is_(False)), 1), else_=0
        )
        off = case((VideoPeek.state == "off", 1), else_=0)
        stmt = (
            select(
                func.count(VideoLink.id),
                func.coalesce(func.sum(ready_manual), 0),
                func.coalesce(func.sum(ready_auto), 0),
                func.coalesce(func.sum(off), 0),
            )
            .select_from(VideoLink)
            .outerjoin(VideoPeek, VideoPeek.link_id == VideoLink.id)
            .where(VideoLink.active)
        )
        total, manual, auto, off_count = (await self.session.execute(stmt)).one()
        missing = max(0, int(total) - int(manual) - int(auto) - int(off_count))
        return {
            "total": int(total),
            "manual": int(manual),
            "auto": int(auto),
            "missing": missing,
            "off": int(off_count),
        }
