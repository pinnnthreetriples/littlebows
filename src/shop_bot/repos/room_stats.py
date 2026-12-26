"""What the spins of the secret room add up to, for the owner's report (services/games/
room_report.py). A spin from before the record of its settings (`room_spins.config_id`) is in no
number, nor is an admin's, nor any of the people in `without` of the span. Times are naive UTC."""

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import ColumnElement, distinct, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import Game, GamePlay
from shop_bot.db.models.room import KEY, RoomSpin, TryKeyMove
from shop_bot.repos import play_runs
from shop_bot.repos.play_stats import Switch
from shop_bot.repos.span import Span


@dataclass(frozen=True)
class RoomGroup:
    """The spins by the same settings that paid the same; `limited`: the big sectors were closed."""

    config_id: int
    limited: bool
    stars: int
    spins: int


@dataclass(frozen=True)
class KeyMove:
    """A change of a player's keys, in the order they happened. `game`: the kind of the game the
    keys were won in; None: they came from no game."""

    user_id: int
    amount: int
    kind: str
    ref: int | None
    game: str | None


class RoomStatsRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    @staticmethod
    def _where(span: Span, config_id: int | None = None) -> list[ColumnElement[bool]]:
        mine = RoomSpin.config_id.is_not(None)
        if config_id is not None:
            mine = RoomSpin.config_id == config_id
        bounds = span.bounds(RoomSpin.created_at, RoomSpin.user_id)
        return [mine, RoomSpin.admin.is_(False), *bounds]

    async def groups(self, span: Span, config_id: int | None = None) -> list[RoomGroup]:
        what = (RoomSpin.config_id, RoomSpin.limited, RoomSpin.stars)
        stmt = select(*what, func.count()).where(*self._where(span, config_id)).group_by(*what)
        rows = (await self.session.execute(stmt)).all()
        return [RoomGroup(int(c or 0), limited, stars, int(n)) for c, limited, stars, n in rows]

    async def players(self, span: Span) -> int:
        stmt = select(func.count(distinct(RoomSpin.user_id))).where(*self._where(span))
        return int(await self.session.scalar(stmt) or 0)

    async def moments(self, span: Span) -> list[datetime]:
        stmt = select(RoomSpin.created_at).where(*self._where(span))
        return list(await self.session.scalars(stmt))

    async def returned(
        self, now: datetime, since: datetime, days: tuple[int, int], out: frozenset[int]
    ) -> tuple[int, int]:
        """play_runs.returned of every spin, recorded or not. `out`: the admins."""
        rows = play_runs.rows_of(
            RoomSpin.user_id, RoomSpin.id, RoomSpin.created_at, RoomSpin.stars == 0
        ).where(*Span(without=out).bounds(RoomSpin.created_at, RoomSpin.user_id))
        return await play_runs.returned(self.session, rows, now, since, days)

    async def first_at(self) -> datetime | None:
        """When the record began."""
        first = select(func.min(RoomSpin.id)).where(RoomSpin.config_id.is_not(None))
        stmt = select(RoomSpin.created_at).where(RoomSpin.id == first.scalar_subquery())
        return await self.session.scalar(stmt)

    async def switches(self, since: datetime) -> list[Switch]:
        """Every change of the room's settings since then, an admin's spins too; the latest first."""
        was = func.lag(RoomSpin.config_id).over(order_by=RoomSpin.id)
        drawn = (
            select(RoomSpin.created_at.label("at"), was.label("was"), RoomSpin.config_id)
            .where(RoomSpin.created_at >= since, RoomSpin.config_id.is_not(None))
            .subquery()
        )
        stmt = (
            select(drawn.c.at, drawn.c.was, drawn.c.config_id)
            .where(drawn.c.was != drawn.c.config_id)
            .order_by(drawn.c.at.desc())
        )
        return [Switch(at, was, new) for at, was, new in (await self.session.execute(stmt)).all()]

    async def spent_in(self, span: Span) -> set[int]:
        """The spins of the span, by id."""
        return set(await self.session.scalars(select(RoomSpin.id).where(*self._where(span))))

    async def key_moves(self, span: Span) -> list[KeyMove]:
        """The whole ledger of the keys of everyone who spun in the span, in its order."""
        spun = select(RoomSpin.user_id).where(*self._where(span))
        stmt = (
            select(
                TryKeyMove.user_id, TryKeyMove.amount, TryKeyMove.kind, TryKeyMove.ref, Game.kind
            )
            .outerjoin(
                GamePlay,
                (GamePlay.id == TryKeyMove.ref) & TryKeyMove.kind.in_(("prize", "chest", "deck")),
            )
            .outerjoin(Game, Game.id == GamePlay.game_id)
            .where(TryKeyMove.what == KEY, TryKeyMove.user_id.in_(spun))
            .order_by(TryKeyMove.user_id, TryKeyMove.id)
        )
        return [KeyMove(*row) for row in (await self.session.execute(stmt)).all()]
