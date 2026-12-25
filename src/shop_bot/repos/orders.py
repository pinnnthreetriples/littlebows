from collections.abc import Iterable
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import Order
from shop_bot.db.models.video_delivery import VideoDelivery

PAID_STATUSES = ("pending", "delivering", "delivered", "done")


class OrderRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def add(self, order: Order) -> Order:
        self.session.add(order)
        await self.session.flush()
        return order

    async def get(self, order_id: int) -> Order | None:
        return await self.session.get(Order, order_id)

    async def untold(self, sources: Iterable[str], since: datetime, until: datetime) -> list[int]:
        """The orders of `sources` made from `since` to `until` whose player may not know of them
        yet, oldest first. Only a «delivered» one is the player's: a held one is «pending». One with
        videos in the queue to the chat is the queue's business."""
        queued = select(VideoDelivery.id).where(VideoDelivery.order_id == Order.id).exists()
        stmt = select(Order.id).where(
            Order.status == "delivered",
            Order.notified_at.is_(None),
            Order.source.in_(sources),
            Order.created_at.between(since, until),
            ~queued,
        )
        return list(await self.session.scalars(stmt.order_by(Order.id)))
