"""What the spins of the secret room add up to, for the owner's report (services/games/room_report.py),
and the hats of «Сапёр». Admins' spins, and those made before the records, are not counted. Times
are naive UTC."""

from dataclasses import dataclass

from sqlalchemy import and_, case, distinct, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import Game, GamePlay
from shop_bot.db.models.play_stats import GameKey, PlayStat, RoomStat
from shop_bot.db.models.room import RoomSpin
from shop_bot.repos.span import Span

STREAK = "streak"


@dataclass(frozen=True)
class RoomGroup:
    """The spins with the same numbers; `limited`: the big sectors were closed to the player."""

    config_id: int
    limited: bool
    prize_id: int
    stars: int  # what one such spin gave
    spins: int


class RoomReportRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    @staticmethod
    def _spins(span: Span):
        return (RoomStat.admin.is_(False), *span.bounds(RoomSpin.created_at, RoomSpin.user_id))

    async def groups(self, span: Span) -> list[RoomGroup]:
        by = (RoomStat.config_id, RoomStat.limited, RoomSpin.prize_id, RoomSpin.stars)
        stmt = (
            select(*by, func.count())
            .join(RoomStat, RoomStat.spin_id == RoomSpin.id)
            .where(*self._spins(span))
            .group_by(*by)
        )
        rows = (await self.session.execute(stmt)).all()
        return [RoomGroup(int(c), bool(w), int(p), int(s), int(n)) for c, w, p, s, n in rows]

    async def players(self, span: Span) -> int:
        stmt = (
            select(func.count(distinct(RoomSpin.user_id)))
            .join(RoomStat, RoomStat.spin_id == RoomSpin.id)
            .where(*self._spins(span))
        )
        return int(await self.session.scalar(stmt) or 0)

    async def origins(self, span: Span) -> dict[tuple[str | None, str | None], tuple[int, int]]:
        """(the game's title, the kind of try) that gave the key → (spins, stars); (None, STREAK): a
        gift for days in a row; (None, None): a key older than its record."""
        gift = and_(GameKey.id.is_not(None), GameKey.play_id.is_(None))
        source = case((gift, STREAK), else_=GamePlay.source)
        stmt = (
            select(Game.title, source, func.count(), func.sum(RoomSpin.stars))
            .select_from(RoomSpin)
            .join(RoomStat, RoomStat.spin_id == RoomSpin.id)
            .outerjoin(GameKey, GameKey.spin_id == RoomSpin.id)
            .outerjoin(GamePlay, GamePlay.id == GameKey.play_id)
            .outerjoin(Game, Game.id == GamePlay.game_id)
            .where(*self._spins(span))
            .group_by(Game.title, source)
        )
        rows = (await self.session.execute(stmt)).all()
        return {(title, kind): (int(n), int(stars)) for title, kind, n, stars in rows}

    async def hats(self, game_id: int, span: Span) -> tuple[int, int, dict[str, int]]:
        """(the games whose hats the page told, the hats opened in them, the first hats by place)."""
        first = func.substr(PlayStat.hats, 1, 1)
        stmt = (
            select(first, func.count(), func.sum(func.length(PlayStat.hats)))
            .join(GamePlay, GamePlay.id == PlayStat.play_id)
            .where(
                PlayStat.admin.is_(False),
                PlayStat.hats.is_not(None),
                GamePlay.game_id == game_id,
                *span.bounds(GamePlay.created_at, GamePlay.user_id),
            )
            .group_by(first)
        )
        rows = (await self.session.execute(stmt)).all()
        places = {str(place): int(n) for place, n, _ in rows}
        return sum(places.values()), sum(int(hats) for *_, hats in rows), places

    async def unfinished(self, game_id: int, span: Span) -> int:
        """The games of «Сапёр» left before the last hat: fewer hats told than the play had."""
        opened = func.length(PlayStat.hats)
        reveal = func.json_array_length(GamePlay.result, "$.reveal")
        stmt = (
            select(func.coalesce(func.sum(case((opened < reveal, 1), else_=0)), 0))
            .join(GamePlay, GamePlay.id == PlayStat.play_id)
            .where(
                PlayStat.admin.is_(False),
                PlayStat.hats.is_not(None),
                GamePlay.game_id == game_id,
                *span.bounds(GamePlay.created_at, GamePlay.user_id),
            )
        )
        return int(await self.session.scalar(stmt) or 0)
