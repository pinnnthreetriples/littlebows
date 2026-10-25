from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.catalog import Product, StockItem


class CatalogRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def products(self, only_active: bool = True) -> list[Product]:
        stmt = select(Product).order_by(Product.sort, Product.id)
        if only_active:
            stmt = stmt.where(Product.active.is_(True))
        return list((await self.session.scalars(stmt)).all())

    async def product(self, product_id: int) -> Product | None:
        return await self.session.get(Product, product_id)

    async def stock_counts(self) -> dict[int, int]:
        stmt = (
            select(StockItem.product_id, func.count())
            .where(StockItem.order_id.is_(None))
            .group_by(StockItem.product_id)
        )
        return {int(row[0]): int(row[1]) for row in await self.session.execute(stmt)}

    async def stock_left(self, product_id: int) -> int:
        stmt = select(func.count()).where(
            StockItem.product_id == product_id, StockItem.order_id.is_(None)
        )
        return int(await self.session.scalar(stmt) or 0)

    async def free_item(self, product_id: int) -> StockItem | None:
        stmt = (
            select(StockItem)
            .where(StockItem.product_id == product_id, StockItem.order_id.is_(None))
            .order_by(StockItem.id)
            .limit(1)
        )
        return await self.session.scalar(stmt)

    async def stock_preview(self, product_id: int, limit: int, offset: int = 0) -> list[str]:
        """Unsold units in the order they are sold (as free_item picks them), skipping offset."""
        stmt = (
            select(StockItem.content)
            .where(StockItem.product_id == product_id, StockItem.order_id.is_(None))
            .order_by(StockItem.id)
            .limit(limit)
            .offset(offset)
        )
        return list((await self.session.scalars(stmt)).all())

    async def unsold_contents(self, product_id: int) -> list[str]:
        stmt = (
            select(StockItem.content)
            .where(StockItem.product_id == product_id, StockItem.order_id.is_(None))
            .order_by(StockItem.id)
        )
        return list((await self.session.scalars(stmt)).all())

    async def add_stock(self, product_id: int, lines: list[str]) -> None:
        self.session.add_all(StockItem(product_id=product_id, content=line) for line in lines)
        await self.session.flush()

    async def clear_stock(self, product_id: int) -> int:
        items = await self.session.scalars(
            select(StockItem).where(
                StockItem.product_id == product_id, StockItem.order_id.is_(None)
            )
        )
        removed = 0
        for item in items.all():
            await self.session.delete(item)
            removed += 1
        await self.session.flush()
        return removed
