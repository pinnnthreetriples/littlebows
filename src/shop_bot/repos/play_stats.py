"""What the plays of the wheel and «Сапёр» add up to, for the owner's report
(services/games/play_report.py). Read from the plays and the record of their draws (db/models/
play_draws.py): a play from before that record is in no number, nor is an admin's, nor any of the
people in `without` of the span. Times are naive UTC."""

from dataclasses import dataclass
from datetime import datetime
from typing import Any

from sqlalchemy import ColumnElement, Select, and_, case, distinct, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.discounts import WonDiscount
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.play_draws import GameConfig, GameRefusal, PlayDraw
from shop_bot.db.models.sale import SaleChest
from shop_bot.db.models.scenarios import NewbieChest
from shop_bot.db.models.shop import PromoCode
from shop_bot.repos import play_runs
from shop_bot.repos.play_runs import total
from shop_bot.repos.span import Span

NOTHING = and_(GamePlay.videos_count == 0, GamePlay.tries_count == 0, GamePlay.discount_pct == 0)


@dataclass(frozen=True)
class Group:
    """The plays that spent the same kind of try, drew by the same odds and won the same prize."""

    config_id: int
    source: str  # «free», «bonus», «bought»
    weights: dict[str, int]  # {prize id: weight} of the draw
    prize_id: int | None
    plays: int
    videos: int
    tries: int
    empty: int  # of the plays, those that won nothing


@dataclass(frozen=True)
class Videos:
    """What became of the won videos: kept by the player, sent as nobody chose in time (`late`),
    sold for keys; and the wins still waiting for the choice."""

    kept: int
    late: int
    sold: int
    waiting: int


@dataclass(frozen=True)
class Switch:
    """The first draw by other settings than the one before it."""

    at: datetime
    before: int  # the ids of the settings
    after: int


class PlayStatsRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    @staticmethod
    def _where(game_id: int, span: Span, config_id: int | None = None) -> list[ColumnElement[bool]]:
        found = [
            GamePlay.game_id == game_id,
            PlayDraw.admin.is_(False),
            *span.bounds(GamePlay.created_at, GamePlay.user_id),
        ]
        return found if config_id is None else [*found, PlayDraw.config_id == config_id]

    async def groups(self, game_id: int, span: Span, config_id: int | None = None) -> list[Group]:
        """The plays of the game in groups; `config_id`: only those by these settings."""
        what = (PlayDraw.config_id, GamePlay.source, PlayDraw.weights, GamePlay.prize_id)
        stmt = (
            select(
                *what,
                func.count(),
                total(GamePlay.videos_count),
                total(GamePlay.tries_count),
                total(case((NOTHING, 1), else_=0)),
            )
            .join(PlayDraw, PlayDraw.play_id == GamePlay.id)
            .where(*self._where(game_id, span, config_id))
            .group_by(*what)
        )
        rows = (await self.session.execute(stmt)).all()
        return [
            Group(row[0], row[1], row[2], row[3], *(int(value) for value in row[4:]))
            for row in rows
        ]

    async def players(self, game_id: int, span: Span) -> dict[str, int]:
        """The players by the kind of try they played on, and all of them under «all»."""
        kinds = [
            func.count(distinct(case((GamePlay.source == source, GamePlay.user_id))))
            for source in ("free", "bonus", "bought")
        ]
        stmt = (
            select(func.count(distinct(GamePlay.user_id)), *kinds)
            .join(PlayDraw, PlayDraw.play_id == GamePlay.id)
            .where(*self._where(game_id, span))
        )
        row = (await self.session.execute(stmt)).one()
        names = ("all", "free", "bonus", "bought")
        return {name: int(n) for name, n in zip(names, row, strict=True)}

    async def moments(self, game_id: int, span: Span) -> list[datetime]:
        stmt = (
            select(GamePlay.created_at)
            .join(PlayDraw, PlayDraw.play_id == GamePlay.id)
            .where(*self._where(game_id, span))
        )
        return list(await self.session.scalars(stmt))

    async def capped(self, game_id: int, span: Span) -> tuple[dict[str, int], int]:
        """(the plays by the hidden limits that changed their draw, as `game_plays.capped` lists
        them; the plays that were a step of the newbie's scenario)."""
        stmt = (
            select(GamePlay.capped, func.count(), func.count(GamePlay.scenario_run_id))
            .join(PlayDraw, PlayDraw.play_id == GamePlay.id)
            .where(*self._where(game_id, span))
            .group_by(GamePlay.capped)
        )
        found: dict[str, int] = {}
        scripted = 0
        for names, count, steps in (await self.session.execute(stmt)).all():
            scripted += int(steps)
            for name in filter(None, names.split(",")):
                found[name] = found.get(name, 0) + int(count)
        return found, scripted

    async def refusals(self, game: str, first_day: str, last_day: str) -> dict[str, int]:
        """The refused plays of the `game` («wheel», «mines», «room») by the reason, over the
        shop's days, both included."""
        stmt = (
            select(GameRefusal.reason, func.sum(GameRefusal.count))
            .where(GameRefusal.game == game, GameRefusal.day.between(first_day, last_day))
            .group_by(GameRefusal.reason)
        )
        return {str(name): int(n) for name, n in (await self.session.execute(stmt)).all()}

    async def videos(self, game_id: int, span: Span) -> Videos:
        kept = func.coalesce(GamePlay.deck_kept, 0)
        waits = and_(GamePlay.held_at.is_not(None), GamePlay.deck_sold.is_(None))
        stmt = (
            select(
                total(case((PlayDraw.late.is_(False), kept), else_=0)),
                total(case((PlayDraw.late.is_(True), kept), else_=0)),
                total(GamePlay.deck_sold),
                total(case((waits, 1), else_=0)),
            )
            .join(PlayDraw, PlayDraw.play_id == GamePlay.id)
            .where(GamePlay.videos_count > 0, *self._where(game_id, span))
        )
        return Videos(*(int(value) for value in (await self.session.execute(stmt)).one()))

    async def chests(self, game_id: int, span: Span) -> tuple[dict[str, int], int]:
        """The three chests of a win of one video: (how each ended, the tries paid for them); those
        still waiting are left out."""
        stmt = (
            select(NewbieChest.outcome, func.count(), total(NewbieChest.paid_tries))
            .join(GamePlay, GamePlay.id == NewbieChest.play_id)
            .join(PlayDraw, PlayDraw.play_id == GamePlay.id)
            .where(NewbieChest.outcome.is_not(None), *self._where(game_id, span))
            .group_by(NewbieChest.outcome)
        )
        rows = (await self.session.execute(stmt)).all()
        return {str(name): int(n) for name, n, _ in rows}, sum(int(paid) for *_, paid in rows)

    async def sales(self, game_id: int, span: Span) -> tuple[int, int, int]:
        """The discounts that came as chests: (given, that sold anything, the tries paid)."""
        stmt = (
            select(func.count(), total(func.min(SaleChest.bought, 1)), total(SaleChest.paid_tries))
            .join(GamePlay, GamePlay.id == SaleChest.play_id)
            .join(PlayDraw, PlayDraw.play_id == GamePlay.id)
            .where(*self._where(game_id, span))
        )
        given, used, tries = (await self.session.execute(stmt)).one()
        return int(given), int(used), int(tries)

    async def coupons(self, game_id: int, span: Span) -> tuple[int, int]:
        """The 24-hour coupons: (given, used by a paid purchase)."""
        stmt = (
            select(func.count(), total(func.min(func.coalesce(PromoCode.uses, 0), 1)))
            .select_from(WonDiscount)
            .join(GamePlay, GamePlay.id == WonDiscount.play_id)
            .join(PlayDraw, PlayDraw.play_id == GamePlay.id)
            .outerjoin(PromoCode, PromoCode.id == WonDiscount.promo_id)
            .where(*self._where(game_id, span))
        )
        given, used = (await self.session.execute(stmt)).one()
        return int(given), int(used)

    async def hats(self, game_id: int, span: Span) -> dict[str, int]:
        """The stories of the hats the players opened in «Сапёр» and how many plays told each."""
        stmt = (
            select(PlayDraw.hats, func.count())
            .join(GamePlay, GamePlay.id == PlayDraw.play_id)
            .where(PlayDraw.hats.is_not(None), *self._where(game_id, span))
            .group_by(PlayDraw.hats)
        )
        return {str(hats): int(n) for hats, n in (await self.session.execute(stmt)).all()}

    async def dry(
        self, game_id: int, span: Span, least: int, gone_before: datetime
    ) -> tuple[int, int, int]:
        """play_runs.dry of the recorded plays."""
        rows = (
            self._rows()
            .join(PlayDraw, PlayDraw.play_id == GamePlay.id)
            .where(*self._where(game_id, Span(without=span.without)))
        )
        return await play_runs.dry(self.session, rows, span, least, gone_before)

    async def returned(
        self,
        game_id: int,
        now: datetime,
        since: datetime,
        days: tuple[int, int],
        out: frozenset[int],
    ) -> tuple[int, int]:
        """play_runs.returned of every play of the game, recorded or not: a player who played before
        the record is no newcomer. `out`: the admins."""
        bounds = Span(without=out).bounds(GamePlay.created_at, GamePlay.user_id)
        rows = self._rows().where(GamePlay.game_id == game_id, *bounds)
        return await play_runs.returned(self.session, rows, now, since, days)

    @staticmethod
    def _rows() -> Select[*tuple[Any, ...]]:
        return play_runs.rows_of(GamePlay.user_id, GamePlay.id, GamePlay.created_at, NOTHING)

    async def configs(self, ids: set[int]) -> dict[int, dict[str, Any]]:
        """What the settings with these ids were (services/games/record.py)."""
        stmt = select(GameConfig.id, GameConfig.data).where(GameConfig.id.in_(ids))
        return {key: data for key, data in (await self.session.execute(stmt)).all()}

    async def first_at(self) -> datetime | None:
        """When the record began."""
        first = select(func.min(PlayDraw.play_id)).scalar_subquery()
        return await self.session.scalar(select(GamePlay.created_at).where(GamePlay.id == first))

    async def switches(self, since: datetime) -> list[Switch]:
        """Every change of the pool's settings since then, as the plays of all its games met them,
        an admin's too; the latest first."""
        was = func.lag(PlayDraw.config_id).over(order_by=PlayDraw.play_id)
        drawn = (
            select(GamePlay.created_at.label("at"), was.label("was"), PlayDraw.config_id)
            .join(PlayDraw, PlayDraw.play_id == GamePlay.id)
            .where(GamePlay.created_at >= since)
            .subquery()
        )
        stmt = (
            select(drawn.c.at, drawn.c.was, drawn.c.config_id)
            .where(drawn.c.was != drawn.c.config_id)
            .order_by(drawn.c.at.desc())
        )
        return [Switch(at, was, new) for at, was, new in (await self.session.execute(stmt)).all()]
