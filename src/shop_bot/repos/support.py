"""Queries shared by the support client, operators and dispatcher."""

from typing import Any

from sqlalchemy import case, func, select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.support import (
    SupportAdminRead,
    SupportAttachment,
    SupportDraft,
    SupportLease,
    SupportMessage,
    SupportOutbox,
    SupportTelegramRef,
    SupportThread,
)


def waiting():
    # A late album element may add a question without changing its logical message ID.
    return SupportThread.closed.is_(False) & SupportThread.waiting_since.is_not(None)


class SupportRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def thread_for_user(self, user_id: int, create: bool = False) -> SupportThread | None:
        if create:
            stmt = insert(SupportThread).values(user_id=user_id)
            await self.session.execute(stmt.on_conflict_do_nothing(index_elements=["user_id"]))
        return await self.session.scalar(
            select(SupportThread).where(SupportThread.user_id == user_id)
        )

    async def get_thread(self, thread_id: int) -> SupportThread | None:
        return await self.session.get(SupportThread, thread_id)

    async def get_message(self, message_id: int) -> SupportMessage | None:
        return await self.session.get(SupportMessage, message_id)

    async def confirmed_album_draft(self, admin_id: int, group: str) -> SupportDraft | None:
        return await self.session.scalar(
            select(SupportDraft)
            .where(
                SupportDraft.admin_id == admin_id,
                SupportDraft.message_id.is_not(None),
                SupportDraft.content["media_group_id"].as_string() == group,
            )
            .order_by(SupportDraft.id.desc())
            .limit(1)
        )

    async def history(
        self, thread_id: int, before: int = 0, limit: int = 10, client: bool = False
    ) -> list[SupportMessage]:
        stmt = select(SupportMessage).where(SupportMessage.thread_id == thread_id)
        if before:
            stmt = stmt.where(SupportMessage.id < before)
        if client:
            stmt = stmt.where(SupportMessage.visible.is_(True))
        stmt = stmt.order_by(SupportMessage.id.desc()).limit(min(max(limit, 1), 100))
        return list((await self.session.scalars(stmt)).all())

    async def attachments(
        self, message_id: int, *, client: bool = False
    ) -> list[SupportAttachment]:
        stmt = select(SupportAttachment).where(SupportAttachment.message_id == message_id)
        rows = list((await self.session.scalars(stmt.order_by(SupportAttachment.position))).all())
        if not client:
            return rows
        message = await self.get_message(message_id)
        if message is None or not message.visible:
            return []
        if message.direction != "out":
            return rows
        return await self._sent_attachments(message_id, rows)

    async def _sent_attachments(
        self, message_id: int, rows: list[SupportAttachment]
    ) -> list[SupportAttachment]:
        source_ids: set[int] = set()
        legacy_files: set[str] = set()
        for job in await self.outbox(message_id):
            part = job.payload
            if (
                job.kind != "reply"
                or job.state != "sent"
                or part.get("role", "content") != "content"
            ):
                continue
            if "_source_ids" in part:
                source_ids.update(part["_source_ids"])
                continue
            for item in part.get("items", [part]):
                file_id = item.get("file_id") or item.get("media")
                if isinstance(file_id, str):
                    legacy_files.add(file_id)
        return [
            row
            for row in rows
            if row.source_message_id in source_ids or row.file_id in legacy_files
        ]

    async def attachment(self, attachment_id: int) -> SupportAttachment | None:
        return await self.session.get(SupportAttachment, attachment_id)

    async def list_threads(
        self, status: str = "waiting", limit: int = 10, offset: int = 0
    ) -> list[SupportThread]:
        stmt = select(SupportThread)
        if status == "waiting":
            stmt = stmt.where(waiting()).order_by(SupportThread.waiting_since, SupportThread.id)
        else:
            if status == "closed":
                stmt = stmt.where(SupportThread.closed.is_(True))
            elif status == "answered":
                stmt = stmt.where(SupportThread.closed.is_(False), ~waiting())
            stmt = stmt.order_by(SupportThread.updated_at.desc(), SupportThread.id.desc())
        return list((await self.session.scalars(stmt.limit(limit).offset(offset))).all())

    async def count_waiting(self) -> int:
        stmt = select(func.count()).select_from(SupportThread).where(waiting())
        return int(await self.session.scalar(stmt) or 0)

    async def telegram_ref(
        self, bot_id: int, chat_id: int, telegram_message_id: int
    ) -> SupportTelegramRef | None:
        stmt = select(SupportTelegramRef).where(
            SupportTelegramRef.bot_id == bot_id,
            SupportTelegramRef.chat_id == chat_id,
            SupportTelegramRef.telegram_message_id == telegram_message_id,
        )
        return await self.session.scalar(stmt)

    async def get_draft(self, draft_id: int) -> SupportDraft | None:
        return await self.session.get(SupportDraft, draft_id)

    async def lease(self, thread_id: int) -> SupportLease | None:
        return await self.session.get(SupportLease, thread_id)

    async def outbox(self, message_id: int) -> list[SupportOutbox]:
        stmt = select(SupportOutbox).where(SupportOutbox.message_id == message_id)
        return list((await self.session.scalars(stmt.order_by(SupportOutbox.id))).all())

    async def get_outbox(self, outbox_id: int) -> SupportOutbox | None:
        return await self.session.get(SupportOutbox, outbox_id)

    async def mark_read(self, thread_id: int, admin_id: int, message_id: int) -> None:
        stmt = insert(SupportAdminRead).values(
            thread_id=thread_id, admin_id=admin_id, message_id=message_id
        )
        await self.session.execute(
            stmt.on_conflict_do_update(
                index_elements=["thread_id", "admin_id"],
                set_={"message_id": func.max(SupportAdminRead.message_id, message_id)},
            )
        )

    async def health(self) -> dict[str, Any]:
        """Queue totals; notification failure is separate from accepted questions."""
        counts = await self.session.execute(
            select(SupportOutbox.state, func.count()).group_by(SupportOutbox.state)
        )
        result: dict[str, Any] = {
            state: 0
            for state in (
                "pending",
                "sending",
                "retry_wait",
                "sent",
                "failed",
                "unknown",
                "cancelled",
            )
        }
        result.update({state: int(count) for state, count in counts})
        result["oldest_pending_at"] = await self.session.scalar(
            select(func.min(SupportOutbox.created_at)).where(
                SupportOutbox.state.in_(["pending", "sending", "retry_wait"])
            )
        )
        result["failed_notifications"] = int(
            await self.session.scalar(
                select(func.count())
                .select_from(SupportOutbox)
                .where(SupportOutbox.kind == "notify", SupportOutbox.state == "failed")
            )
            or 0
        )
        result["all_notifications_failed_threads"] = await self._failed_notification_threads()
        return result

    async def _failed_notification_threads(self) -> int:
        latest = (
            select(func.max(SupportOutbox.id).label("id"))
            .where(SupportOutbox.kind == "notify")
            .group_by(SupportOutbox.thread_id, SupportOutbox.recipient_id)
            .subquery()
        )
        failures = (
            select(SupportOutbox.thread_id)
            .join(latest, SupportOutbox.id == latest.c.id)
            .group_by(SupportOutbox.thread_id)
            .having(func.sum(case((SupportOutbox.state == "failed", 1), else_=0)) == func.count())
            .subquery()
        )
        return int(await self.session.scalar(select(func.count()).select_from(failures)) or 0)
