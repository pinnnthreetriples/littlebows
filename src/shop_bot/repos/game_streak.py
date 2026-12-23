"""The days a player used a free try (`game_plays.day`), for the daily streak
(services/games/streak.py), and the owner's numbers of it."""

from datetime import datetime

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from shop_bot.db.models.games import GamePlay


class GameStreakRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def free_days(self, user_id: int) -> list[str]:
        """The shop days the user used a free try on (any game), latest first."""
        stmt = (
            select(GamePlay.day)
            .where(GamePlay.user_id == user_id, GamePlay.day.is_not(None))
            .distinct()
            .order_by(GamePlay.day.desc())
        )
        return [str(day) for day in (await self.session.scalars(stmt)).all()]

    async def give_up_days(self, guest_id: int, user_id: int) -> None:
        """Before a guest's plays become the account's (services/web_guests.py): one play of a game
        may name a day (`uq_game_plays_free_day`). Where the account's does already, the guest's
        gives up its `day` and stays as it was, free and with all it won: the account's own says
        that the free try of the day is used."""
        own = aliased(GamePlay)
        used = select(own.id).where(
            own.user_id == user_id, own.game_id == GamePlay.game_id, own.day == GamePlay.day
        )
        await self.session.execute(
            update(GamePlay).where(GamePlay.user_id == guest_id, used.exists()).values(day=None)
        )

    async def recent_days(self, since: str) -> dict[int, set[str]]:
        """Per user: the free-try days from `since` on (a shop date, inclusive)."""
        stmt = select(GamePlay.user_id, GamePlay.day).where(GamePlay.day >= since).distinct()
        found: dict[int, set[str]] = {}
        for user_id, day in (await self.session.execute(stmt)).all():
            found.setdefault(int(user_id), set()).add(str(day))
        return found

    async def tries_given(self, since: datetime) -> int:
        """Bonus tries the streak gave since `since` (UTC, like created_at)."""
        stmt = select(func.coalesce(func.sum(GamePlay.streak_tries), 0)).where(
            GamePlay.created_at >= since
        )
        return int(await self.session.scalar(stmt) or 0)
