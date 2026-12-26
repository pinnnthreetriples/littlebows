"""Writes how the wheel, «Сапёр» and the secret room drew (db/models/play_draws.py);
`stats` and `room_stats` read it for the owner's report."""

from datetime import datetime

from sqlalchemy import func, or_, select, update
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.play_draws import GameConfig, GameRefusal, PlayDraw
from shop_bot.repos.play_stats import PlayStatsRepo
from shop_bot.repos.room_stats import RoomStatsRepo


class PlayDrawRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.stats = PlayStatsRepo(session)
        self.room_stats = RoomStatsRepo(session)

    async def config(self, kind: str, digest: str, data: dict) -> int:
        """The id of these settings, written down when they are new. Under the play's writer lock:
        a new row is added once."""
        known = await self.session.scalar(select(GameConfig.id).where(GameConfig.digest == digest))
        if known is not None:
            return known
        made = GameConfig(kind=kind, digest=digest, data=data)
        self.session.add(made)
        await self.session.flush()
        return made.id

    async def chosen(self, play_id: int, at: datetime, late: bool) -> None:
        """The choice about the play's videos is made; `late`: the time ran out. A play with no
        record stays without one."""
        await self.session.execute(
            update(PlayDraw).where(PlayDraw.play_id == play_id).values(chosen_at=at, late=late)
        )

    async def hats(self, user_id: int, play_id: int, hats: str) -> None:
        """The hats opened in the user's own play; of two stories of one play the longer stays."""
        mine = select(GamePlay.id).where(GamePlay.id == play_id, GamePlay.user_id == user_id)
        longer = or_(PlayDraw.hats.is_(None), func.length(PlayDraw.hats) < len(hats))
        await self.session.execute(
            update(PlayDraw)
            .where(PlayDraw.play_id == mine.scalar_subquery(), longer)
            .values(hats=hats)
            .execution_options(synchronize_session=False)
        )

    async def refused(self, day: str, game: str, reason: str) -> None:
        """One more refused play of the `day` (shop time)."""
        row = insert(GameRefusal).values(day=day, game=game, reason=reason, count=1)
        await self.session.execute(
            row.on_conflict_do_update(
                index_elements=["day", "game", "reason"], set_={"count": GameRefusal.count + 1}
            )
        )
