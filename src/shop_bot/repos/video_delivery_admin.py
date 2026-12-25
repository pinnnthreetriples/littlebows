"""What the admins' alerts and the order card need to know about, and do to, stuck deliveries."""

from datetime import datetime, timedelta

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import Order, User
from shop_bot.db.models.video_delivery import VideoDelivery

REMIND_EVERY = timedelta(minutes=30)
REMIND_FOR = timedelta(hours=24)
FAILED = VideoDelivery.last_error != ""


async def reminders(session: AsyncSession, now: datetime) -> list[VideoDelivery]:
    """Videos that still wait for a person half an hour after the admins were told; for a day."""
    stmt = select(VideoDelivery).where(
        VideoDelivery.status == "uncertain",
        VideoDelivery.alerted_at <= now - REMIND_EVERY,
        VideoDelivery.created_at > now - REMIND_FOR,
    )
    return list(await session.scalars(stmt.order_by(VideoDelivery.id).limit(50)))


async def mark_alerted(session: AsyncSession, item_ids: list[int], now: datetime) -> None:
    await session.execute(
        update(VideoDelivery).where(VideoDelivery.id.in_(item_ids)).values(alerted_at=now)
    )


async def postpone(session: AsyncSession, item_id: int, now: datetime, until: datetime) -> None:
    """A due delivery goes behind the others; one that waits for a later time keeps it."""
    await session.execute(
        update(VideoDelivery)
        .where(VideoDelivery.id == item_id, VideoDelivery.next_attempt_at <= now)
        .values(next_attempt_at=until)
    )


async def progress(session: AsyncSession, order_id: int) -> tuple[int, int]:
    """How many videos of the order were sent, and how many it has."""
    sent = func.count().filter(VideoDelivery.status == "sent")
    stmt = select(sent, func.count()).where(VideoDelivery.order_id == order_id)
    done, total = (await session.execute(stmt)).one()
    return int(done), int(total)


async def problem_count(session: AsyncSession) -> int:
    stmt = (
        select(func.count())
        .select_from(VideoDelivery)
        .where(VideoDelivery.status.in_(("uncertain", "pending")), FAILED)
    )
    return int(await session.scalar(stmt) or 0)


async def uncertain_ids(session: AsyncSession, order_id: int) -> list[int]:
    stmt = select(VideoDelivery.id).where(
        VideoDelivery.order_id == order_id, VideoDelivery.status == "uncertain"
    )
    return list(await session.scalars(stmt.order_by(VideoDelivery.position)))


async def hurry(session: AsyncSession, order_id: int, now: datetime) -> int:
    """«Отправить сейчас»: the failed videos of the order are tried at once, and its buyer is
    taken for reachable again (if they still block the bot, the next try parks them again).
    How many videos that was."""
    owner = select(Order.user_id).where(Order.id == order_id).scalar_subquery()
    await session.execute(update(User).where(User.id == owner).values(blocked=False))
    result = await session.execute(
        update(VideoDelivery)
        .where(VideoDelivery.order_id == order_id, VideoDelivery.status == "pending", FAILED)
        .values(next_attempt_at=now)
    )
    return int(getattr(result, "rowcount", 0) or 0)
