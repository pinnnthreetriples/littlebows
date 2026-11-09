from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import Order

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
