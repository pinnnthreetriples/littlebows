"""The numbers behind the hidden limits of the free game (services/games/limits.py) and the
owner's view of them. Times are UTC, as `game_plays.created_at` is stored.

Every number here but a game's own is of the pool games only (repos/reels.py `pool_plays`): what
«Барабаны» gives comes from its own prizes, so it must neither use up the caps and the budget of
the common pool nor move its odds."""

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import GamePlay
from shop_bot.repos.reels import pool_plays
from shop_bot.repos.span import others

# The plays the limits watch: the day's free try and won (or gifted) tries.
WATCHED = ("free", "bonus")


@dataclass(frozen=True)
class Winner:
    user_id: int
    videos: int  # from every play of the period
    watched: int  # from free and won tries


class GameLimitsRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def player(
        self, user_id: int, week_from: datetime, day_from: datetime
    ) -> tuple[int, int]:
        """(videos won since `week_from`, tries won since `day_from`) by the user's free and won
        plays; a newbie's scenario play is outside the limits and does not count. One query over
        the (user_id, created_at) index."""
        start = min(week_from, day_from)
        stmt = select(
            func.coalesce(
                func.sum(case((GamePlay.created_at >= week_from, GamePlay.videos_count), else_=0)),
                0,
            ),
            func.coalesce(
                func.sum(case((GamePlay.created_at >= day_from, GamePlay.tries_count), else_=0)),
                0,
            ),
        ).where(
            GamePlay.user_id == user_id,
            GamePlay.created_at >= start,
            GamePlay.source.in_(WATCHED),
            GamePlay.scenario_run_id.is_(None),
            pool_plays(),
        )
        videos, tries = (await self.session.execute(stmt)).one()
        return int(videos), int(tries)

    async def watched_videos(self, since: datetime) -> int:
        """Videos all the players won by free and won plays since `since`: what the week's budget
        counts. A newbie's scenario gift is outside it, as it is outside the player's own cap, or
        the gifts alone would spend the budget and leave the other players no video to win."""
        stmt = select(func.coalesce(func.sum(GamePlay.videos_count), 0)).where(
            GamePlay.created_at >= since,
            GamePlay.source.in_(WATCHED),
            GamePlay.scenario_run_id.is_(None),
            pool_plays(),
        )
        return int(await self.session.scalar(stmt) or 0)

    async def watched_plays(
        self, since: datetime, game_id: int, without: frozenset[int] = frozenset()
    ) -> tuple[int, int]:
        """(plays, videos) of the game's free and won plays since `since`, those of `without`
        left out: what such a play really gave, the hidden limits included."""
        stmt = select(func.count(), func.coalesce(func.sum(GamePlay.videos_count), 0)).where(
            GamePlay.game_id == game_id,
            GamePlay.created_at >= since,
            GamePlay.source.in_(WATCHED),
            *others(GamePlay.user_id, without),
        )
        plays, videos = (await self.session.execute(stmt)).one()
        return int(plays), int(videos)

    async def videos_by_source(self, since: datetime) -> dict[str, int]:
        """Videos the games gave since `since`, by the try spent (free, bonus, bought)."""
        stmt = (
            select(GamePlay.source, func.coalesce(func.sum(GamePlay.videos_count), 0))
            .where(GamePlay.created_at >= since, pool_plays())
            .group_by(GamePlay.source)
        )
        return {str(s): int(v) for s, v in (await self.session.execute(stmt)).all()}

    async def capped_plays(self, since: datetime) -> int:
        """Plays since `since` whose draw a hidden limit changed."""
        stmt = select(func.count()).where(
            GamePlay.created_at >= since, GamePlay.capped != "", pool_plays()
        )
        return int(await self.session.scalar(stmt) or 0)

    async def top_winners(self, since: datetime, limit: int) -> list[Winner]:
        """The players who won the most videos since `since`, most first."""
        total = func.sum(GamePlay.videos_count)
        watched = func.sum(case((GamePlay.source.in_(WATCHED), GamePlay.videos_count), else_=0))
        stmt = (
            select(GamePlay.user_id, total, watched)
            .where(GamePlay.created_at >= since, GamePlay.videos_count > 0, pool_plays())
            .group_by(GamePlay.user_id)
            .order_by(total.desc(), GamePlay.user_id)
            .limit(limit)
        )
        rows = (await self.session.execute(stmt)).all()
        return [Winner(int(u), int(v), int(w or 0)) for u, v, w in rows]
