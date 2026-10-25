from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import Order, TopUp, User
from shop_bot.repos.orders import PAID_STATUSES


class StatsRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def users_since(self, since: datetime | None) -> int:
        stmt = select(func.count()).select_from(User)
        if since is not None:
            stmt = stmt.where(User.created_at >= since)
        return int(await self.session.scalar(stmt) or 0)

    async def buyers(self) -> int:
        """Users with at least one paid order."""
        stmt = select(func.count(func.distinct(Order.user_id))).where(
            Order.status.in_(PAID_STATUSES)
        )
        return int(await self.session.scalar(stmt) or 0)

    async def orders_since(self, since: datetime) -> tuple[int, int]:
        stmt = select(func.count(), func.coalesce(func.sum(Order.total_cents), 0)).where(
            Order.created_at >= since, Order.status.in_(PAID_STATUSES)
        )
        count, total = (await self.session.execute(stmt)).one()
        return int(count), int(total)

    async def topups_since(self, since: datetime) -> int:
        stmt = select(func.coalesce(func.sum(TopUp.amount_cents), 0)).where(
            TopUp.created_at >= since, TopUp.status == "paid"
        )
        return int(await self.session.scalar(stmt) or 0)

    async def top_products(self, since: datetime, limit: int = 5) -> list[tuple[str, int]]:
        stmt = (
            select(Order.product_name, func.count(Order.id))
            .where(Order.created_at >= since, Order.status.in_(PAID_STATUSES))
            .group_by(Order.product_name)
            .order_by(func.count(Order.id).desc())
            .limit(limit)
        )
        return [(str(row[0]), int(row[1])) for row in await self.session.execute(stmt)]

    async def sources(self, limit: int = 10) -> list[tuple[str, int]]:
        stmt = (
            select(User.source, func.count())
            .where(User.source.is_not(None))
            .group_by(User.source)
            .order_by(func.count().desc())
            .limit(limit)
        )
        return [(str(row[0]), int(row[1])) for row in await self.session.execute(stmt)]
