from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import desc, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.copier import CopierTask


class CopierRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def create(
        self,
        user_id: int,
        source: str,
        target: str,
        limit_count: int | None = None,
        media_filter: str = "all",
        *,
        preset: str = "safe",
        clear_mode: str = "none",
        filter_data: dict[str, Any] | None = None,
        writer_kind: str | None = None,
        charged_cents: int = 0,
    ) -> CopierTask:
        task = CopierTask(
            user_id=user_id,
            source=source,
            target=target,
            limit_count=limit_count,
            media_filter=media_filter,
            preset=preset,
            clear_mode=clear_mode,
            filter_data=filter_data,
            writer_kind=writer_kind,
            charged_cents=charged_cents,
            status="pending",
        )
        self.session.add(task)
        await self.session.flush()
        return task

    async def claim_refund(self, task_id: int) -> tuple[int, int] | None:
        """Marks the whole charge as returned, once: (user id, cents) for the caller that wins it,
        None for everyone after (or when nothing was charged). Credit the balance in the same
        transaction."""
        stmt = (
            update(CopierTask)
            .where(
                CopierTask.id == task_id,
                CopierTask.charged_cents > 0,
                CopierTask.refunded_cents == 0,
            )
            .values(refunded_cents=CopierTask.charged_cents)
            .returning(CopierTask.user_id, CopierTask.charged_cents)
        )
        row = (await self.session.execute(stmt)).first()
        return (row[0], row[1]) if row else None

    async def get(self, task_id: int) -> CopierTask | None:
        return await self.session.get(CopierTask, task_id)

    async def active_for_user(self, user_id: int) -> CopierTask | None:
        stmt = (
            select(CopierTask)
            .where(
                CopierTask.user_id == user_id,
                CopierTask.status.in_(("pending", "running")),
            )
            .order_by(desc(CopierTask.id))
            .limit(1)
        )
        return (await self.session.scalars(stmt)).first()

    async def recent_for_user(self, user_id: int, limit: int = 5) -> Sequence[CopierTask]:
        stmt = (
            select(CopierTask)
            .where(CopierTask.user_id == user_id)
            .order_by(desc(CopierTask.id))
            .limit(limit)
        )
        return (await self.session.scalars(stmt)).all()

    async def unfinished(self) -> Sequence[CopierTask]:
        """Tasks the last process never finished, oldest first: what a restart must pick up again."""
        stmt = (
            select(CopierTask)
            .where(CopierTask.status.in_(("pending", "running")))
            .order_by(CopierTask.id)
        )
        return (await self.session.scalars(stmt)).all()

    async def mark_started(self, task_id: int, writer_kind: str | None = None) -> None:
        task = await self.get(task_id)
        if task is None or task.status not in ("pending", "running"):
            return
        task.status = "running"
        if task.started_at is None:
            task.started_at = datetime.now(UTC).replace(tzinfo=None)
        if writer_kind is not None:
            task.writer_kind = writer_kind
        await self.session.flush()

    async def set_boundary(self, task_id: int, delete_before_id: int) -> None:
        task = await self.get(task_id)
        if task is not None:
            task.delete_before_id = delete_before_id
            await self.session.flush()

    async def set_total(self, task_id: int, total_count: int) -> None:
        task = await self.get(task_id)
        if task is not None:
            task.total_count = total_count
            await self.session.flush()

    async def get_many(self, task_ids: Sequence[int]) -> list[CopierTask]:
        if not task_ids:
            return []
        stmt = select(CopierTask).where(CopierTask.id.in_(task_ids))
        by_id = {t.id: t for t in await self.session.scalars(stmt)}
        return [by_id[i] for i in task_ids if i in by_id]

    async def update_progress(
        self,
        task_id: int,
        copied_count: int,
        failed_count: int,
        skipped_count: int,
        last_source_id: int | None = None,
        done_posts: int | None = None,
        pace_seconds: float | None = None,
    ) -> None:
        """Counters and resume point only; a stopped or finished task never goes back to 'running'."""
        task = await self.get(task_id)
        if task is None:
            return
        task.copied_count = copied_count
        task.failed_count = failed_count
        task.skipped_count = skipped_count
        if last_source_id is not None:
            task.last_source_id = last_source_id
        if done_posts is not None:
            task.done_posts = done_posts
        if pace_seconds is not None:
            task.pace_seconds = pace_seconds
        if task.status == "pending":
            task.status = "running"
        await self.session.flush()

    async def finish(
        self,
        task_id: int,
        status: str,
        copied_count: int | None = None,
        failed_count: int | None = None,
        skipped_count: int | None = None,
        error_message: str | None = None,
        emoji_stripped: int | None = None,
    ) -> None:
        task = await self.get(task_id)
        if task is None:
            return
        # The stop button wins over whatever the job reports a moment later.
        if task.status != "cancelled":
            task.status = status
            task.error_message = error_message
        if copied_count is not None:
            task.copied_count = copied_count
        if failed_count is not None:
            task.failed_count = failed_count
        if skipped_count is not None:
            task.skipped_count = skipped_count
        if emoji_stripped is not None:
            task.emoji_stripped = emoji_stripped
        task.finished_at = datetime.now(UTC).replace(tzinfo=None)
        await self.session.flush()
