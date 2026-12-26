"""The runs of plays with no win and the players who came back, counted the same way for every
game: a game only says what its plays are (`rows_of`). Times are naive UTC."""

from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import (
    ColumnElement,
    Select,
    SQLColumnExpression,
    and_,
    case,
    distinct,
    func,
    select,
)
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.repos.span import Span


def total(value: Any) -> ColumnElement[int]:
    """The sum, 0 when there is nothing to add up."""
    return func.coalesce(func.sum(value), 0)


def rows_of(
    who: SQLColumnExpression[int],
    play_id: SQLColumnExpression[int],
    at: SQLColumnExpression[datetime],
    lost: ColumnElement[bool],
) -> Select[*tuple[Any, ...]]:
    """The plays of a game as this module reads them: whose, which, when, whether it won nothing."""
    return select(
        who.label("user_id"), play_id.label("play_id"), at.label("at"), lost.label("lost")
    )


async def dry(
    session: AsyncSession,
    plays: Select[*tuple[Any, ...]],
    span: Span,
    least: int,
    gone_before: datetime,
) -> tuple[int, int, int]:
    """The plays with no win in a row, within the span: (the longest run, the players who had one
    of `least` or more, those of them who stopped on it: their last play of all ends it and was
    before `gone_before`). `plays`: rows_of the game."""
    # Who has a run in the span has his last play no earlier: older plays need not be read.
    lately = plays.subquery()
    every = select(lately).where(*Span(span.since).bounds(lately.c.at, lately.c.user_id)).subquery()
    wins = func.sum(case((every.c.lost, 0), else_=1)).over(
        partition_by=every.c.user_id, order_by=every.c.play_id
    )
    found = (
        select(every.c.user_id, every.c.play_id, every.c.lost, wins.label("block"))
        .where(*span.bounds(every.c.at, every.c.user_id))
        .subquery()
    )
    runs = (
        select(found.c.user_id, func.count().label("n"), func.max(found.c.play_id).label("ends"))
        .where(found.c.lost)
        .group_by(found.c.user_id, found.c.block)
        .subquery()
    )
    last = (
        select(
            every.c.user_id,
            func.max(every.c.play_id).label("play_id"),
            func.max(every.c.at).label("at"),
        )
        .group_by(every.c.user_id)
        .subquery()
    )
    long = runs.c.n >= least
    left = and_(long, runs.c.ends == last.c.play_id, last.c.at < gone_before)
    stmt = select(
        func.coalesce(func.max(runs.c.n), 0),
        func.count(distinct(case((long, runs.c.user_id)))),
        func.count(distinct(case((left, runs.c.user_id)))),
    ).join(last, last.c.user_id == runs.c.user_id)
    longest, had, stopped = (await session.execute(stmt)).one()
    return int(longest), int(had), int(stopped)


async def returned(
    session: AsyncSession,
    plays: Select[*tuple[Any, ...]],
    now: datetime,
    since: datetime,
    days: tuple[int, int],
) -> tuple[int, int]:
    """The players whose first play was after `since`: (those for whom `days[1]` days after it have
    passed, those of them who played again from `days[0]` to `days[1]` days after it, 24 hours
    each). `plays`: rows_of the game."""
    every, again = plays.subquery(), plays.subquery()
    first = (
        select(every.c.user_id, func.min(every.c.at).label("at"))
        .group_by(every.c.user_id)
        .subquery()
    )
    back = and_(
        func.julianday(again.c.at) >= func.julianday(first.c.at) + days[0],
        func.julianday(again.c.at) < func.julianday(first.c.at) + days[1],
    )
    each = (
        select(func.max(case((back, 1), else_=0)).label("came"))
        .select_from(first)
        .join(again, again.c.user_id == first.c.user_id)
        .where(first.c.at >= since, first.c.at <= now - timedelta(days=days[1]))
        .group_by(first.c.user_id)
        .subquery()
    )
    stmt = select(func.count(), total(each.c.came))
    players, came = (await session.execute(stmt)).one()
    return int(players), int(came)
