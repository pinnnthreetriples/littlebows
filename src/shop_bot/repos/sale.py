"""The chests of a «Скидка» sector (db/models/sale.py `SaleChest`). Times are naive UTC."""

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.sale import SaleChest
from shop_bot.repos.span import Span

DONE = "done"


@dataclass(frozen=True)
class SaleTotals:
    """The offers made in a span, those that sold anything, the videos, the game stars (before the
    prices in tries) and the tries."""

    given: int
    sold: int
    videos: int
    stars: int
    tries: int


class SaleRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def of_play(self, play_id: int) -> SaleChest | None:
        return await self.session.get(SaleChest, play_id, populate_existing=True)

    async def add(self, sale: SaleChest) -> None:
        self.session.add(sale)
        await self.session.flush()

    async def open_before(self, before: datetime) -> list[int]:
        """The plays whose offer is still open though it was made before `before`."""
        stmt = select(SaleChest.play_id).where(
            SaleChest.state != DONE, SaleChest.created_at < before
        )
        return list(await self.session.scalars(stmt))

    async def totals(self, span: Span) -> SaleTotals:
        sold = func.coalesce(func.sum(func.min(SaleChest.bought, 1)), 0)
        stmt = select(
            func.count(),
            sold,
            func.coalesce(func.sum(SaleChest.bought), 0),
            func.coalesce(func.sum(SaleChest.paid), 0),
            func.coalesce(func.sum(SaleChest.paid_tries), 0),
        ).where(*span.bounds(SaleChest.created_at, SaleChest.user_id))
        given, sold_n, videos, stars, tries = (await self.session.execute(stmt)).one()
        return SaleTotals(int(given), int(sold_n), int(videos), int(stars), int(tries))
