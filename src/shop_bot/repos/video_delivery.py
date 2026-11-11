from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import case, delete, func, or_, select, update
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import Order
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.videos import VideoIssue
from shop_bot.repos.video_aliases import normalize, targets
from shop_bot.repos.video_history import UNKNOWN_OUTCOME, retained
from shop_bot.repos.video_rate import reserve
from shop_bot.repos.video_sequence import blocked
from shop_bot.services.channel_posts import parse_post


class VideoDeliveryRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def enqueue(self, order: Order, *, not_before: datetime | None = None) -> bool:
        existing = await self.session.scalar(
            select(VideoDelivery.id)
            .where(
                VideoDelivery.order_id == order.id,
            )
            .limit(1)
        )
        if existing is not None:
            return True
        rows: list[dict[str, Any]] = [
            dict(
                order_id=order.id,
                position=n,
                url=url.strip(),
                status="pending",
                attempts=0,
                last_error="",
            )
            for n, url in enumerate(order.content.splitlines())
            if parse_post(url)
        ]
        if not rows:
            return False
        sources = await targets(self.session, [row["url"] for row in rows])
        for row in rows:
            if not_before is not None:
                row["next_attempt_at"] = not_before
            link = sources.get(normalize(row["url"]))
            row.update(
                link_id=link.id if link else None,
                file_id=link.file_id if link else None,
                media_kind=link.media_kind if link else None,
            )
        await self.session.execute(insert(VideoDelivery).on_conflict_do_nothing(), rows)
        order.status = "delivering"
        return True

    async def release(self, order_id: int, now: datetime) -> None:
        await self.session.execute(
            update(VideoDelivery)
            .where(
                VideoDelivery.order_id == order_id,
                VideoDelivery.status == "pending",
                VideoDelivery.attempts == 0,
                VideoDelivery.started_at.is_(None),
                VideoDelivery.next_attempt_at > now,
            )
            .values(next_attempt_at=now)
        )

    async def get(self, item_id: int) -> VideoDelivery | None:
        return await self.session.get(VideoDelivery, item_id, populate_existing=True)

    async def ids(self, now: datetime, order_id: int | None = None, limit: int = 25) -> list[int]:
        due = or_(
            (VideoDelivery.status == "pending")
            & (VideoDelivery.next_attempt_at <= now)
            & ~blocked(),
            (VideoDelivery.status == "sending")
            & (VideoDelivery.started_at < now - timedelta(minutes=5)),
        )
        stmt = (
            select(VideoDelivery.id)
            .where(due)
            .order_by(VideoDelivery.next_attempt_at, VideoDelivery.id)
        )
        if order_id is not None:
            stmt = stmt.where(VideoDelivery.order_id == order_id)
        return list(await self.session.scalars(stmt.limit(limit)))

    async def claim(self, item_id: int, now: datetime, token: str) -> bool:
        stmt = (
            update(VideoDelivery)
            .where(
                VideoDelivery.id == item_id,
                VideoDelivery.status == "pending",
                VideoDelivery.next_attempt_at <= now,
                ~blocked(),
                select(Order.id)
                .where(Order.id == VideoDelivery.order_id, Order.status != "cancelled")
                .exists(),
            )
            .values(status="sending", token=token, started_at=now)
        )
        result = await self.session.execute(stmt)
        if getattr(result, "rowcount", 0) != 1:
            return False
        owner = await self.session.scalar(
            select(Order.user_id)
            .join(
                VideoDelivery,
                VideoDelivery.order_id == Order.id,
            )
            .where(VideoDelivery.id == item_id)
        )
        if owner is None:
            return False
        ready = await reserve(self.session, owner, now)
        if ready > now:
            await self.finish(
                item_id, token, proven_unsent=True, status="pending", next_attempt_at=ready
            )
            return False
        await self.session.execute(
            update(VideoDelivery)
            .where(VideoDelivery.id == item_id)
            .values(attempts=VideoDelivery.attempts + 1)
        )
        return True

    async def finish(
        self, item_id: int, token: str, *, proven_unsent: bool = False, **values: object
    ) -> None:
        status = values.get("status")
        if status == "pending" or (status == "uncertain" and proven_unsent):
            cancelled = (
                select(Order.id)
                .where(
                    Order.id == VideoDelivery.order_id,
                    Order.status == "cancelled",
                )
                .exists()
            )
            values["status"] = case((cancelled, "cancelled"), else_=status)
        result = await self.session.execute(
            update(VideoDelivery)
            .where(
                VideoDelivery.id == item_id,
                VideoDelivery.status == "sending",
                VideoDelivery.token == token,
            )
            .values(**values)
        )
        if proven_unsent and getattr(result, "rowcount", 0) == 1:
            unused = select(VideoDelivery.link_id).where(
                VideoDelivery.id == item_id,
                VideoDelivery.status == "cancelled",
                ~VideoDelivery.last_error.startswith(UNKNOWN_OUTCOME),
            )
            await self.session.execute(
                delete(VideoIssue).where(
                    VideoIssue.order_id
                    == select(VideoDelivery.order_id)
                    .where(VideoDelivery.id == item_id)
                    .scalar_subquery(),
                    VideoIssue.link_id.in_(unused),
                    ~retained(item_id),
                )
            )

    async def complete(self, order_id: int) -> bool:
        remaining = await self.session.scalar(
            select(func.count())
            .select_from(VideoDelivery)
            .where(
                VideoDelivery.order_id == order_id,
                VideoDelivery.status != "sent",
            )
        )
        if remaining:
            return False
        await self.session.execute(
            update(Order)
            .where(Order.id == order_id, Order.status != "cancelled")
            .values(status="delivered")
        )
        await self.session.execute(
            update(Invoice)
            .where(
                Invoice.order_id == order_id,
                Invoice.status == "delivering",
            )
            .values(status="delivered", delivered_at=func.now())
        )
        return True

    async def problems(
        self,
        *,
        unalerted: bool = False,
        offset: int = 0,
        limit: int = 50,
        now: datetime | None = None,
    ) -> list[VideoDelivery]:
        stmt = (
            select(VideoDelivery)
            .where(
                VideoDelivery.status.in_(("uncertain", "pending")),
                VideoDelivery.last_error != "",
            )
            .order_by(VideoDelivery.id)
        )
        if unalerted:
            stmt = stmt.where(VideoDelivery.alerted_at.is_(None))
        if now is not None:
            stmt = stmt.where(
                or_(
                    VideoDelivery.status == "uncertain",
                    VideoDelivery.created_at <= now - timedelta(minutes=10),
                )
            )
        return list(await self.session.scalars(stmt.offset(offset).limit(limit)))

    async def summary(self) -> dict[str, int]:
        rows = await self.session.execute(
            select(VideoDelivery.status, func.count()).group_by(VideoDelivery.status)
        )
        return {status: count for status, count in rows}

    async def ready_orders(self) -> list[int]:
        owns = select(VideoDelivery.id).where(VideoDelivery.order_id == Order.id)
        pending = owns.where(VideoDelivery.status != "sent")
        stmt = select(Order.id).where(
            Order.status == "delivering", owns.exists(), ~pending.exists()
        )
        return list(await self.session.scalars(stmt.limit(25)))

    async def resolve(self, item_id: int, status: str, now: datetime) -> bool:
        stmt = (
            update(VideoDelivery)
            .where(
                VideoDelivery.id == item_id,
                VideoDelivery.status == "uncertain",
            )
            .values(
                status=status,
                next_attempt_at=now,
                last_error=UNKNOWN_OUTCOME if status == "pending" else "",
                alerted_at=None,
            )
        )
        if status == "pending":
            stmt = stmt.where(
                select(Order.id)
                .where(
                    Order.id == VideoDelivery.order_id,
                    Order.status != "cancelled",
                )
                .exists()
            )
        result = await self.session.execute(stmt)
        return getattr(result, "rowcount", 0) == 1

    async def cancel(self, order_id: int) -> None:
        unused = select(VideoDelivery.link_id).where(
            VideoDelivery.order_id == order_id,
            VideoDelivery.status == "pending",
            VideoDelivery.link_id.is_not(None),
            ~VideoDelivery.last_error.startswith(UNKNOWN_OUTCOME),
        )
        await self.session.execute(
            delete(VideoIssue).where(
                VideoIssue.order_id == order_id,
                VideoIssue.link_id.in_(unused),
                ~retained(),
            )
        )
        await self.session.execute(
            update(VideoDelivery)
            .where(
                VideoDelivery.order_id == order_id,
                VideoDelivery.status.in_(("pending", "uncertain")),
            )
            .values(
                status="cancelled",
                last_error=case(
                    (
                        VideoDelivery.status == "uncertain",
                        UNKNOWN_OUTCOME + VideoDelivery.last_error,
                    ),
                    else_=VideoDelivery.last_error,
                ),
            )
        )
        await self.session.execute(
            update(Order).where(Order.id == order_id).values(status="cancelled")
        )
