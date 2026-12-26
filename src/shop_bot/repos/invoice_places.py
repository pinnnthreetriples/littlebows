"""How many invoices each screen asked for and how many of them were paid, for the owner's report
(services/games/asked_report.py)."""

from dataclasses import dataclass

from sqlalchemy import and_, case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.invoices import Invoice
from shop_bot.repos.play_runs import total
from shop_bot.repos.span import Span
from shop_bot.repos.stats import Money, kept


@dataclass(frozen=True)
class Asked:
    """The invoices of one kind of goods asked for from one screen; None: the screen is unknown."""

    place: str | None
    kind: str
    asked: int
    paid: int
    money: Money  # what the paid ones brought


async def asked(session: AsyncSession, span: Span) -> list[Asked]:
    """By the time the invoice was asked for. One a 100% code paid asks for no money: not counted.
    A refunded one is not paid."""
    paid = and_(*kept())
    stmt = (
        select(
            Invoice.place,
            Invoice.kind,
            func.count(),
            total(case((paid, 1), else_=0)),
            total(case((and_(paid, Invoice.method == "stars"), Invoice.stars), else_=0)),
            total(case((and_(paid, Invoice.method != "stars"), Invoice.cents), else_=0)),
        )
        .where(Invoice.method != "promo", *span.bounds(Invoice.created_at, Invoice.user_id))
        .group_by(Invoice.place, Invoice.kind)
        .order_by(func.count().desc())
    )
    rows = (await session.execute(stmt)).all()
    return [Asked(*row[:4], Money(int(row[4]), int(row[5]))) for row in rows]
