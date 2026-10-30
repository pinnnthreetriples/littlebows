from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import Order

PAID_STATUSES = ("pending", "delivered", "done")


class OrderRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def add(self, order: Order) -> Order:
        self.session.add(order)
        await self.session.flush()
        return order

    async def get(self, order_id: int) -> Order | None:
        return await self.session.get(Order, order_id)

    async def move(self, order_id: int, allowed: tuple[str, ...], status: str) -> bool:
        """Sets the status only from an `allowed` one, in one statement: True for exactly one
        caller, so two admins acting on the same order at once cannot both win."""
        stmt = update(Order).where(Order.id == order_id, Order.status.in_(allowed))
        result = await self.session.execute(stmt.values(status=status))
        return bool(getattr(result, "rowcount", 0) == 1)

    async def for_user(self, user_id: int, limit: int = 10, offset: int = 0) -> list[Order]:
        stmt = (
            select(Order)
            .where(Order.user_id == user_id)
            .order_by(Order.id.desc())
            .limit(limit)
            .offset(offset)
        )
        return list((await self.session.scalars(stmt)).all())

    async def count_all_for(self, user_id: int) -> int:
        stmt = select(func.count()).where(Order.user_id == user_id)
        return int(await self.session.scalar(stmt) or 0)

    async def count_for(self, user_id: int) -> int:
        stmt = select(func.count()).where(Order.user_id == user_id, Order.status.in_(PAID_STATUSES))
        return int(await self.session.scalar(stmt) or 0)

    async def counts_for(self, user_ids: list[int]) -> dict[int, int]:
        stmt = (
            select(Order.user_id, func.count())
            .where(Order.user_id.in_(user_ids), Order.status.in_(PAID_STATUSES))
            .group_by(Order.user_id)
        )
        return {user_id: int(n) for user_id, n in (await self.session.execute(stmt)).all()}

    async def count_status(self, status: str) -> int:
        stmt = select(func.count()).where(Order.status == status)
        return int(await self.session.scalar(stmt) or 0)

    async def count_in(self, statuses: tuple[str, ...]) -> int:
        stmt = select(func.count()).select_from(Order)
        if statuses:
            stmt = stmt.where(Order.status.in_(statuses))
        return int(await self.session.scalar(stmt) or 0)

    async def by_status(
        self,
        statuses: tuple[str, ...],
        limit: int = 30,
        offset: int = 0,
        oldest_first: bool = False,
    ) -> list[Order]:
        order = Order.id.asc() if oldest_first else Order.id.desc()
        stmt = select(Order).order_by(order).limit(limit).offset(offset)
        if statuses:
            stmt = stmt.where(Order.status.in_(statuses))
        return list((await self.session.scalars(stmt)).all())
