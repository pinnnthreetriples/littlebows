from datetime import datetime

from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.repeat import (
    RepeatBroadcast,
    RepeatDelivery,
    RepeatMessage,
    RepeatSlot,
)


class RepeatRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def all(self) -> list[RepeatBroadcast]:
        stmt = select(RepeatBroadcast).order_by(RepeatBroadcast.sort, RepeatBroadcast.id)
        return list((await self.session.scalars(stmt)).all())

    async def get(self, broadcast_id: int) -> RepeatBroadcast | None:
        return await self.session.get(RepeatBroadcast, broadcast_id)

    async def enabled(self) -> list[RepeatBroadcast]:
        stmt = select(RepeatBroadcast).where(RepeatBroadcast.enabled.is_(True))
        return list((await self.session.scalars(stmt)).all())

    async def count_enabled(self) -> int:
        stmt = select(func.count()).where(RepeatBroadcast.enabled.is_(True))
        return int(await self.session.scalar(stmt) or 0)

    async def next_sort(self) -> int:
        top = await self.session.scalar(select(func.max(RepeatBroadcast.sort)))
        return 0 if top is None else top + 1

    async def messages(self, broadcast_id: int) -> list[RepeatMessage]:
        stmt = (
            select(RepeatMessage)
            .where(RepeatMessage.broadcast_id == broadcast_id)
            .order_by(RepeatMessage.pos, RepeatMessage.id)
        )
        return list((await self.session.scalars(stmt)).all())

    async def message(self, message_id: int) -> RepeatMessage | None:
        return await self.session.get(RepeatMessage, message_id)

    async def slots(self, broadcast_id: int) -> list[RepeatSlot]:
        stmt = select(RepeatSlot).where(RepeatSlot.broadcast_id == broadcast_id)
        return list((await self.session.scalars(stmt.order_by(RepeatSlot.id))).all())

    async def slot(self, slot_id: int) -> RepeatSlot | None:
        return await self.session.get(RepeatSlot, slot_id)

    async def due_slots(self, now: datetime) -> list[RepeatSlot]:
        """Slots of switched-on broadcasts whose time has come, the longest waiting first."""
        stmt = (
            select(RepeatSlot)
            .join(RepeatBroadcast, RepeatBroadcast.id == RepeatSlot.broadcast_id)
            .where(RepeatBroadcast.enabled.is_(True), RepeatSlot.next_run_at <= now)
            .order_by(RepeatSlot.next_run_at, RepeatSlot.id)
        )
        return list((await self.session.scalars(stmt)).all())

    async def claim(self, slot: RepeatSlot, next_run: datetime, advance: bool) -> bool:
        """Takes the send that is due: moves the slot to `next_run` (and on to the next message
        when `advance`) only if nobody has moved it already. At most one caller gets True."""
        stmt = (
            update(RepeatSlot)
            .where(
                RepeatSlot.id == slot.id,
                RepeatSlot.next_run_at == slot.next_run_at,
                RepeatSlot.cursor == slot.cursor,
            )
            .values(next_run_at=next_run, cursor=slot.cursor + (1 if advance else 0))
            .returning(RepeatSlot.id)
        )
        return (await self.session.execute(stmt)).scalar_one_or_none() is not None

    async def last_messages(self, broadcast_id: int) -> dict[int, int]:
        """user id -> the id of the last message of the broadcast that user received."""
        stmt = select(RepeatDelivery.user_id, RepeatDelivery.message_id).where(
            RepeatDelivery.broadcast_id == broadcast_id
        )
        return {row.user_id: row.message_id for row in (await self.session.execute(stmt)).all()}

    async def remember(self, broadcast_id: int, sent: dict[int, int], now: datetime) -> None:
        """Notes the message each of these users has just received."""
        if not sent:
            return
        known = {
            row.user_id: row
            for row in await self.session.scalars(
                select(RepeatDelivery).where(
                    RepeatDelivery.broadcast_id == broadcast_id,
                    RepeatDelivery.user_id.in_(list(sent)),
                )
            )
        }
        for user_id, message_id in sent.items():
            row = known.get(user_id)
            if row is None:
                self.session.add(
                    RepeatDelivery(
                        broadcast_id=broadcast_id,
                        user_id=user_id,
                        message_id=message_id,
                        sent_at=now,
                    )
                )
            else:
                row.message_id, row.sent_at = message_id, now
        await self.session.flush()

    async def add_report(
        self, broadcast_id: int, delivered: int, blocked: int, failed: int, now: datetime
    ) -> None:
        """Counts one finished run."""
        await self.session.execute(
            update(RepeatBroadcast)
            .where(RepeatBroadcast.id == broadcast_id)
            .values(
                runs=RepeatBroadcast.runs + 1,
                delivered=RepeatBroadcast.delivered + delivered,
                blocked=RepeatBroadcast.blocked + blocked,
                failed=RepeatBroadcast.failed + failed,
                last_sent_at=now,
            )
        )

    async def remove(self, broadcast: RepeatBroadcast) -> None:
        for table in (RepeatDelivery, RepeatMessage, RepeatSlot):
            await self.session.execute(delete(table).where(table.broadcast_id == broadcast.id))
        await self.session.delete(broadcast)
        await self.session.flush()
