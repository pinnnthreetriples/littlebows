"""Who was active on which shop day, and where (`day_visits`): written once a day for each person and
place, read by «👣 Заходили» of the statistics. Every number is counted by the time of the day's
first visit through `Span.bounds`, so the counter, the list and the bars agree."""

from datetime import datetime

from sqlalchemy import case, func, select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import User
from shop_bot.db.models.visits import DayVisit
from shop_bot.repos.list_rows import CameRow, Who
from shop_bot.repos.span import Span

PLACES = BOT, GAME, SITE = "bot", "game", "site"


class DayVisitRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def add(self, user_id: int, day: str, place: str, at: datetime) -> None:
        """The day's first visit stays: a repeated or parallel one changes nothing."""
        stmt = insert(DayVisit).values(user_id=user_id, day=day, place=place, first_at=at)
        await self.session.execute(stmt.on_conflict_do_nothing())

    async def last_and_joined(self, span: Span) -> list[tuple[datetime, datetime | None]]:
        """A row for each person who came in the span: when they came on their last day in it, and
        when they joined."""
        stmt = (
            select(func.max(DayVisit.first_at), User.created_at)
            .outerjoin(User, User.id == DayVisit.user_id)
            .where(*span.bounds(DayVisit.first_at, DayVisit.user_id))
            .group_by(DayVisit.user_id, User.created_at)
        )
        return [(last, joined) for last, joined in await self.session.execute(stmt)]

    async def by_place(self, span: Span) -> dict[str, int]:
        """Different people in each place; one who came to two is in both."""
        stmt = (
            select(DayVisit.place, func.count(func.distinct(DayVisit.user_id)))
            .where(*span.bounds(DayVisit.first_at, DayVisit.user_id))
            .group_by(DayVisit.place)
        )
        found = {place: int(people) for place, people in await self.session.execute(stmt)}
        return {place: found.get(place, 0) for place in PLACES}

    async def moments(self, span: Span) -> list[tuple[int, datetime]]:
        """(who, when) of every day's first visit, for the bars by day."""
        stmt = select(DayVisit.user_id, DayVisit.first_at).where(
            *span.bounds(DayVisit.first_at, DayVisit.user_id)
        )
        return [(int(user_id), at) for user_id, at in await self.session.execute(stmt)]

    async def people(self, span: Span, limit: int, offset: int) -> list[CameRow]:
        """The people `last_and_joined` counts, the latest first, each with their places."""
        last = func.max(DayVisit.first_at)
        been = [func.max(case((DayVisit.place == place, 1), else_=0)) for place in PLACES]
        stmt = (
            select(DayVisit.user_id, User.username, User.first_name, User.created_at, last, *been)
            .outerjoin(User, User.id == DayVisit.user_id)
            .where(*span.bounds(DayVisit.first_at, DayVisit.user_id))
            .group_by(DayVisit.user_id, User.username, User.first_name, User.created_at)
            .order_by(last.desc(), DayVisit.user_id.desc())
            .limit(limit)
            .offset(offset)
        )
        return [
            CameRow(
                Who(int(uid), name, first),
                at,
                joined,
                tuple(place for place, was in zip(PLACES, was_in, strict=True) if was),
            )
            for uid, name, first, joined, at, *was_in in await self.session.execute(stmt)
        ]
