from datetime import datetime
from typing import Any

from sqlalchemy import delete, select, update
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.one_off import OneOffBroadcast
from shop_bot.db.models.shop import User


class OneOffRepo:
    """The one-off broadcasts being sent now (db/models/one_off.py)."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def start(self, draft: dict[str, Any], now: datetime) -> int | None:
        """The id of the new broadcast; None when this draft is being sent already."""
        values = {"chat_id": draft["chat_id"], "message_id": draft["message_id"]}
        stmt = insert(OneOffBroadcast).values(**values, draft=draft, created_at=now)
        return await self.session.scalar(
            stmt.on_conflict_do_nothing().returning(OneOffBroadcast.id)
        )

    async def get(self, broadcast_id: int) -> OneOffBroadcast | None:
        return await self.session.get(OneOffBroadcast, broadcast_id)

    async def unfinished(self) -> list[OneOffBroadcast]:
        stmt = select(OneOffBroadcast).order_by(OneOffBroadcast.id)
        return list((await self.session.scalars(stmt)).all())

    async def people(self, broadcast: OneOffBroadcast) -> list[tuple[int, str | None]]:
        """Whose turn has not come yet, with their languages: the audience (users.audience_langs)
        without those who came after the broadcast was started."""
        stmt = select(User.id, User.lang).where(
            User.id > broadcast.cursor,
            User.created_at <= broadcast.created_at,
            User.blocked.is_(False),
            User.banned.is_(False),
        )
        rows = await self.session.execute(stmt.order_by(User.id))
        return [(row.id, row.lang) for row in rows]

    async def step(
        self, broadcast_id: int, cursor: int, delivered: int, blocked: int, failed: int
    ) -> None:
        """`cursor`'s turn has come; the numbers are what happened since the step before."""
        row = OneOffBroadcast
        stmt = update(row).where(row.id == broadcast_id)
        await self.session.execute(
            stmt.values(
                cursor=cursor,
                delivered=row.delivered + delivered,
                blocked=row.blocked + blocked,
                failed=row.failed + failed,
            )
        )

    async def finish(self, broadcast_id: int) -> None:
        await self.session.execute(
            delete(OneOffBroadcast).where(OneOffBroadcast.id == broadcast_id)
        )
