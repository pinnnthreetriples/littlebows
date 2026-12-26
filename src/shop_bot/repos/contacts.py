"""Writes and counts when the players were reminded, blocked the bot and came back
(db/models/contacts.py). Times are naive UTC."""

from datetime import datetime, timedelta

from sqlalchemy import case, delete, distinct, exists, func, insert, literal, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.contacts import BACK, LEFT, REMINDED, ContactMove
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import User
from shop_bot.repos.play_runs import total
from shop_bot.repos.span import Span

DAY = timedelta(days=1)


class ContactRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def moved(self, user_ids: list[int], *, blocked: bool) -> None:
        """These users are about to become (un)reachable: a row for each of whom it is news."""
        news = select(User.id, literal(LEFT if blocked else BACK)).where(
            User.id.in_(user_ids), User.blocked.is_not(blocked)
        )
        await self.session.execute(insert(ContactMove).from_select(["user_id", "kind"], news))

    async def reminded(self, user_id: int) -> None:
        await self.session.execute(insert(ContactMove).values(user_id=user_id, kind=REMINDED))

    async def people(self, span: Span, kind: str) -> int:
        stmt = select(func.count(distinct(ContactMove.user_id))).where(
            ContactMove.kind == kind, *span.bounds(ContactMove.at, ContactMove.user_id)
        )
        return int(await self.session.scalar(stmt) or 0)

    async def after_reminder(self, span: Span, now: datetime) -> tuple[int, int]:
        """(the reminders sent a day ago or earlier, those of them after which the player played any
        game within 24 hours)."""
        played = exists().where(
            GamePlay.user_id == ContactMove.user_id,
            GamePlay.created_at >= ContactMove.at,
            GamePlay.created_at < func.datetime(ContactMove.at, "+1 day"),
        )
        stmt = select(func.count(), total(case((played, 1), else_=0))).where(
            ContactMove.kind == REMINDED,
            ContactMove.at <= now - DAY,
            *span.bounds(ContactMove.at, ContactMove.user_id),
        )
        sent, came = (await self.session.execute(stmt)).one()
        return int(sent), int(came)

    async def since(self) -> datetime | None:
        """The first row that is kept."""
        return await self.session.scalar(select(func.min(ContactMove.at)))

    async def forget_before(self, moment: datetime) -> None:
        await self.session.execute(delete(ContactMove).where(ContactMove.at < moment))
