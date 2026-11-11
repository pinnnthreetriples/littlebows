"""Short transactions around support delivery; network calls happen between them."""

from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any
from uuid import uuid4

from sqlalchemy import case, delete, exists, func, or_, select, update
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from shop_bot.db.models.support import (
    SupportDraft,
    SupportEvent,
    SupportLease,
    SupportMessage,
    SupportOutbox,
    SupportTelegramRef,
    SupportThread,
)

ORDERING_STATES = ("pending", "retry_wait", "sending", "unknown")


@dataclass(frozen=True)
class Delivery:
    id: int
    thread_id: int
    message_id: int | None
    recipient_id: int
    actor_id: int | None
    kind: str
    payload: dict[str, Any]
    attempts: int
    token: str


class SupportDispatchRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def recover(self, now: datetime) -> None:
        await self.session.execute(
            delete(SupportDraft).where(
                SupportDraft.message_id.is_(None),
                SupportDraft.expires_at <= now,
            )
        )
        await self.session.execute(delete(SupportLease).where(SupportLease.expires_at <= now))
        recovered = await self.session.execute(
            update(SupportOutbox)
            .where(SupportOutbox.state == "sending", SupportOutbox.lease_until <= now)
            .values(
                state="unknown",
                error="Worker lease expired; Telegram may have accepted the message",
                lease_token=None,
                lease_until=None,
            )
            .returning(SupportOutbox.id, SupportOutbox.thread_id, SupportOutbox.actor_id)
        )
        for row in recovered:
            self.session.add(
                SupportEvent(
                    thread_id=row.thread_id,
                    actor_id=row.actor_id,
                    event="delivery_unknown",
                    payload={"outbox_id": row.id, "reason": "expired_lease"},
                )
            )

    def _candidate(self, now: datetime):
        older = aliased(SupportOutbox)
        blocked = exists().where(
            older.thread_id == SupportOutbox.thread_id,
            older.recipient_id == SupportOutbox.recipient_id,
            older.kind == SupportOutbox.kind,
            older.id < SupportOutbox.id,
            older.state.in_(ORDERING_STATES),
            or_(SupportOutbox.kind != "reply", older.payload["role"].as_string() != "label"),
            or_(SupportOutbox.kind == "reply", older.state != "unknown"),
        )
        return (
            select(SupportOutbox.id)
            .where(
                SupportOutbox.state.in_(("pending", "retry_wait")),
                SupportOutbox.next_attempt_at <= now,
                ~blocked,
            )
            .order_by(SupportOutbox.id)
            .limit(1)
            .scalar_subquery()
        )

    async def claim(self, now: datetime) -> Delivery | None:
        token = uuid4().hex
        stmt = (
            update(SupportOutbox)
            .where(SupportOutbox.id == self._candidate(now))
            .values(
                state="sending",
                attempts=SupportOutbox.attempts + 1,
                lease_token=token,
                lease_until=now + timedelta(seconds=120),
            )
            .returning(SupportOutbox)
        )
        row = await self.session.scalar(stmt)
        if row is None:
            return None
        return Delivery(
            row.id,
            row.thread_id,
            row.message_id,
            row.recipient_id,
            row.actor_id,
            row.kind,
            dict(row.payload),
            row.attempts,
            token,
        )

    async def finish(
        self, job: Delivery, state: str, error: str = "", next_at: datetime | None = None
    ) -> bool:
        stmt = (
            update(SupportOutbox)
            .where(
                SupportOutbox.id == job.id,
                SupportOutbox.state == "sending",
                SupportOutbox.lease_token == job.token,
            )
            .values(
                state=state,
                error=error,
                lease_token=None,
                lease_until=None,
                **({"next_attempt_at": next_at} if next_at is not None else {}),
            )
            .returning(SupportOutbox.id)
        )
        changed = await self.session.scalar(stmt) is not None
        if changed:
            self.session.add(
                SupportEvent(
                    thread_id=job.thread_id,
                    actor_id=job.actor_id,
                    event=f"delivery_{state}",
                    payload={"outbox_id": job.id, "attempt": job.attempts},
                )
            )
        return changed

    async def sent(self, job: Delivery, bot_id: int, message_ids: list[int]) -> bool:
        if not await self.finish(job, "sent"):
            return False
        await self.session.execute(
            update(SupportOutbox)
            .where(SupportOutbox.id == job.id)
            .values(telegram_message_id=message_ids[0])
        )
        for message_id in message_ids:
            await self.session.execute(
                insert(SupportTelegramRef)
                .values(
                    bot_id=bot_id,
                    chat_id=job.recipient_id,
                    telegram_message_id=message_id,
                    thread_id=job.thread_id,
                    message_id=job.message_id,
                    kind=job.kind,
                )
                .on_conflict_do_nothing(index_elements=["bot_id", "chat_id", "telegram_message_id"])
            )
        await self.session.flush()
        if (
            job.kind == "reply"
            and job.message_id is not None
            and job.payload.get("role", "content") == "content"
        ):
            await self._reply_progress(job)
        return True

    async def _reply_progress(self, job: Delivery) -> None:
        message = await self.session.get(SupportMessage, job.message_id)
        if message is None:
            return
        message.visible = True
        await self.session.execute(
            update(SupportThread)
            .where(SupportThread.id == job.thread_id)
            .values(updated_at=func.now())
        )
        remaining = await self.session.scalar(
            select(func.count())
            .select_from(SupportOutbox)
            .where(
                SupportOutbox.message_id == job.message_id,
                SupportOutbox.kind == "reply",
                SupportOutbox.state != "sent",
                SupportOutbox.payload["role"].as_string() == "content",
            )
        )
        if remaining:
            return
        boundary = message.reply_to_client_message_id or 0
        boundary_unchanged = exists().where(
            SupportMessage.id == boundary,
            SupportMessage.version <= int(job.payload.get("seen_client_version", 0)),
        )
        answered = case(
            (SupportThread.answered_message_id < boundary, boundary),
            else_=SupportThread.answered_message_id,
        )
        revision = job.payload.get("thread_version")
        unchanged = (
            SupportThread.version == revision if revision is not None else boundary_unchanged
        )
        await self.session.execute(
            update(SupportThread)
            .where(SupportThread.id == job.thread_id)
            .values(
                answered_message_id=answered,
                waiting_since=case(
                    ((SupportThread.last_client_message_id <= answered) & unchanged, None),
                    else_=SupportThread.waiting_since,
                ),
            )
        )
