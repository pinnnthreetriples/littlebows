"""What the owner's report on the purchases and the players reads (services/games/shop_report.py):
the invoices by where they were asked for, the page's openings of the shops and the shop's log. The
admins' own are left out by the span (span.py). Times are naive UTC."""

from dataclasses import dataclass
from datetime import timedelta

from sqlalchemy import and_, case, distinct, exists, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.play_stats import GameEvent
from shop_bot.db.models.shop_log import ShopLog
from shop_bot.repos.span import Span
from shop_bot.repos.stats import kept

EDITS = ("setting", "prize", "tier", "sectors")
SOON = timedelta(days=1)  # a play so soon after a reminder is taken for its answer


@dataclass(frozen=True)
class Asked:
    """The invoices asked for at one place: how many, how many were paid, their price in Stars."""

    origin: str | None
    made: int
    paid: int
    stars: int


class ShopReportRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def invoices(self, span: Span) -> list[Asked]:
        """Made in the span; the free ones of a promo code are not purchases. The most first."""
        paid = and_(*kept())
        stmt = (
            select(
                Invoice.origin,
                func.count(),
                func.sum(case((paid, 1), else_=0)),
                func.sum(case((paid, Invoice.stars), else_=0)),
            )
            .where(
                Invoice.method != "promo",
                *span.bounds(Invoice.created_at, Invoice.user_id),
            )
            .group_by(Invoice.origin)
            .order_by(func.count().desc())
        )
        rows = (await self.session.execute(stmt)).all()
        return [Asked(origin, int(n), int(p), int(stars)) for origin, n, p, stars in rows]

    async def opened(self, span: Span) -> dict[str, int]:
        """How many times each screen opened a shop of the game."""
        scene = func.json_extract(GameEvent.props, "$.scene")
        stmt = (
            select(scene, func.count())
            .where(
                GameEvent.name == "shop_open", *span.bounds(GameEvent.created_at, GameEvent.user_id)
            )
            .group_by(scene)
        )
        return {str(name): int(n) for name, n in (await self.session.execute(stmt)).all()}

    async def log(self, span: Span) -> dict[str, tuple[int, int]]:
        """What the log tells of the players: kind → (lines, the sum of their values)."""
        stmt = (
            select(ShopLog.kind, func.count(), func.coalesce(func.sum(ShopLog.value), 0))
            .where(ShopLog.kind.not_in(EDITS), *span.bounds(ShopLog.created_at, ShopLog.user_id))
            .group_by(ShopLog.kind)
        )
        rows = (await self.session.execute(stmt)).all()
        return {str(kind): (int(n), int(total or 0)) for kind, n, total in rows}

    async def reminded(self, span: Span) -> tuple[int, int]:
        """(the players reminded of the free try, those of them who played within SOON after)."""
        apart = func.julianday(GamePlay.created_at) - func.julianday(ShopLog.created_at)
        played = exists().where(
            GamePlay.user_id == ShopLog.user_id, apart >= 0, apart < SOON.total_seconds() / 86400
        )
        stmt = select(
            func.count(distinct(ShopLog.user_id)),
            func.count(distinct(case((played, ShopLog.user_id)))),
        ).where(ShopLog.kind == "reminder", *span.bounds(ShopLog.created_at, ShopLog.user_id))
        sent, came = (await self.session.execute(stmt)).one()
        return int(sent), int(came)

    async def edits(self, span: Span, limit: int) -> list[ShopLog]:
        """The last changes of the numbers, newest first. They are about no player: a span that
        leaves the admins out would lose them."""
        stmt = (
            select(ShopLog)
            .where(ShopLog.kind.in_(EDITS), *span.bounds(ShopLog.created_at, ShopLog.user_id))
            .order_by(ShopLog.id.desc())
            .limit(limit)
        )
        return list(await self.session.scalars(stmt))
