"""The rows of «📈 Воронка»: the new Telegram users of a span (the cohort) and what they did
from joining until now. Four queries a span; each narrows to the cohort with a subquery.
The names of a page of a list behind a step take one more query over its ids."""

from collections.abc import Collection

from sqlalchemy import Select, and_, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import User
from shop_bot.db.models.visits import SectionVisit
from shop_bot.repos.list_rows import Who
from shop_bot.repos.span import Span
from shop_bot.repos.stats import PAID_AT, kept
from shop_bot.services.funnel import Bill, Cohort, Joined, Play, Visit


def cohort_ids(span: Span) -> Select:
    """The Telegram users who pressed /start in the span, banned and blocked ones included."""
    return select(User.id).where(User.platform == "tg", *span.bounds(User.created_at))


class FunnelRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def cohort(self, span: Span) -> Cohort:
        ids = cohort_ids(span).scalar_subquery()
        people = select(User.id, User.created_at, User.blocked).where(User.id.in_(ids))
        plays = select(GamePlay.user_id, GamePlay.created_at, GamePlay.source).where(
            GamePlay.user_id.in_(ids)
        )
        bills = select(Invoice.user_id, Invoice.kind, Invoice.method, and_(*kept()), PAID_AT).where(
            Invoice.user_id.in_(ids)
        )
        visits = select(SectionVisit.user_id, SectionVisit.section).where(
            SectionVisit.user_id.in_(ids)
        )
        run = self.session.execute
        return Cohort(
            people=tuple(Joined(r[0], r[1], bool(r[2])) for r in await run(people)),
            plays=tuple(Play(r[0], r[1], r[2]) for r in await run(plays)),
            bills=tuple(Bill(r[0], r[1], r[2], bool(r[3]), r[4]) for r in await run(bills)),
            visits=tuple(Visit(r[0], r[1]) for r in await run(visits)),
        )

    async def names(self, ids: Collection[int]) -> dict[int, Who]:
        """The people of a page of a list (a few ids); a person whose row is gone is left out."""
        stmt = select(User.id, User.username, User.first_name).where(User.id.in_(ids))
        return {
            int(uid): Who(int(uid), name, first)
            for uid, name, first in await self.session.execute(stmt)
        }
