"""The moments behind the counters of the statistics, for the bars by day: the very rows a
counter counts (repos/stats.py), each with its time, in one query for all the days of a chart.
The days are told apart in shop time by services/stats_days.py, so a chart is one query, not
one per day, and its bars add up to the counter over the same days."""

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import User
from shop_bot.repos.span import Span
from shop_bot.repos.stats import PAID_AT, kept


class DailyRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def joined(self, span: Span) -> list[datetime]:
        """When the people of `StatsRepo.users_in` joined."""
        stmt = select(User.created_at).where(*span.bounds(User.created_at))
        return list((await self.session.scalars(stmt)).all())

    async def paid_stars(self, span: Span, kind: str | None = None) -> list[tuple[datetime, int]]:
        """The Stars of `StatsRepo.revenue`, payment by payment: (when, Stars)."""
        stmt = select(PAID_AT, Invoice.stars).where(
            *kept(), Invoice.method == "stars", *span.bounds(PAID_AT)
        )
        if kind is not None:
            stmt = stmt.where(Invoice.kind == kind)
        return [(at, int(stars or 0)) for at, stars in await self.session.execute(stmt)]
