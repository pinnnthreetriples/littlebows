"""The moments behind the counters of the statistics, for the bars by day: the very rows a
counter counts (repos/stats.py), each with its time, in one query for all the days of a chart.
The days are told apart in shop time by services/stats_days.py, so a chart is one query, not
one per day, and its bars add up to the counter over the same days."""

from datetime import datetime

from sqlalchemy import select, union_all
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import PromoUse, User
from shop_bot.db.models.videos import VideoIssue
from shop_bot.repos.order_lists import issues
from shop_bot.repos.span import Span
from shop_bot.repos.stats import PAID_AT, kept
from shop_bot.repos.stats_lists import plays_of


class DailyRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def joined(self, span: Span) -> list[datetime]:
        """When the people of `StatsRepo.users_in` joined."""
        stmt = select(User.created_at).where(*span.bounds(User.created_at, User.id))
        return list((await self.session.scalars(stmt)).all())

    async def paid_stars(self, span: Span, kind: str | None = None) -> list[tuple[datetime, int]]:
        """The Stars of `StatsRepo.revenue`, payment by payment: (when, Stars)."""
        stmt = select(PAID_AT, Invoice.stars).where(
            *kept(), Invoice.method == "stars", *span.bounds(PAID_AT, Invoice.user_id)
        )
        if kind is not None:
            stmt = stmt.where(Invoice.kind == kind)
        return [(at, int(stars or 0)) for at, stars in await self.session.execute(stmt)]

    async def issued(self, span: Span, source: str | None = None) -> list[datetime]:
        """When the videos of `OrderListRepo.issued_totals` were handed out."""
        stmt = issues(select(VideoIssue.created_at), span, source)
        return list((await self.session.scalars(stmt)).all())

    async def plays(
        self, span: Span, free: bool | None = None, game_id: int | None = None
    ) -> list[tuple[datetime, bool]]:
        """The plays of `StatsListRepo.plays_totals`: (when, free)."""
        stmt = plays_of(select(GamePlay.created_at, GamePlay.free), span, free, game_id)
        return [(at, bool(is_free)) for at, is_free in await self.session.execute(stmt)]

    async def active(self, span: Span) -> list[tuple[int, datetime]]:
        """The plays and payments of `StatsRepo.active_users`: (who, when)."""
        played = select(GamePlay.user_id, GamePlay.created_at.label("at")).where(
            *span.bounds(GamePlay.created_at, GamePlay.user_id)
        )
        paid = select(Invoice.user_id, PAID_AT).where(
            *kept(), *span.bounds(PAID_AT, Invoice.user_id)
        )
        rows = await self.session.execute(union_all(played, paid))
        return [(int(user_id), at) for user_id, at in rows]

    async def promo_uses(self, span: Span) -> list[datetime]:
        """When the promo codes of `StatsRepo.promo_uses` were used."""
        stmt = select(PromoUse.used_at).where(*span.bounds(PromoUse.used_at, PromoUse.user_id))
        return list((await self.session.scalars(stmt)).all())
