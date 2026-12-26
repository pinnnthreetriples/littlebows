"""What the spins of «Барабаны» add up to, for the owner's report (services/games/reels/report.py).
Read from `reel_spins`, their plays and their settings (`reel_configs`). An admin's spins are his
checks of the game: no number here counts them, nor any spin of the people in `without`
(the admins of now: one may have played before he became an admin). Times are naive UTC."""

from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import ColumnElement, Select, and_, case, distinct, func, select, true
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.discounts import WonDiscount
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.reels import EMPTY, ReelConfig, ReelRefusal, ReelSpin
from shop_bot.db.models.sale import SaleChest
from shop_bot.db.models.scenarios import NewbieChest
from shop_bot.db.models.shop import PromoCode
from shop_bot.repos import play_runs
from shop_bot.repos.play_runs import total
from shop_bot.repos.reels import pool_plays
from shop_bot.repos.span import Span, others

PLAYERS: ColumnElement[bool] = ReelSpin.admin.is_(False)


@dataclass(frozen=True)
class Group:
    """The spins of one kind of try («free», «bonus», «bought») made by the settings `config_id`."""

    config_id: int | None
    source: str
    spins: int
    hits: int
    cost: int  # the stars really paid for them
    stars: int  # won
    videos: int  # won, burned ones too
    tries: int  # won


@dataclass(frozen=True)
class Gears:
    """The rounds of «Лови шестерёнки»: offered after a spin, used by one, the gears `caught` in
    the used ones, the rounds with every one caught, the prizes they `added`."""

    offered: int
    used: int
    caught: int
    full: int
    added: int


@dataclass(frozen=True)
class Videos:
    """What became of the won videos: kept by the player, sent as nobody chose, sold, burned."""

    kept: int
    late: int
    sold: int
    burned: int
    tries: int  # paid for the other chests of a won video (services/games/chests.py)


def _won(kind: str) -> ColumnElement[int]:
    return total(case((ReelSpin.kind == kind, ReelSpin.amount), else_=0))


def _rows(without: frozenset[int]) -> Select[*tuple[Any, ...]]:
    """The players' spins as play_runs.py reads them."""
    lost = ReelSpin.kind == EMPTY
    rows = play_runs.rows_of(ReelSpin.user_id, ReelSpin.play_id, ReelSpin.created_at, lost)
    return rows.where(PLAYERS, *others(ReelSpin.user_id, without))


class ReelStatsRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def groups(self, span: Span) -> list[Group]:
        stmt = (
            select(
                ReelSpin.config_id,
                ReelSpin.source,
                func.count(),
                total(case((ReelSpin.kind != EMPTY, 1), else_=0)),
                total(ReelSpin.cost),
                _won("stars"),
                _won("videos"),
                _won("tries"),
            )
            .where(PLAYERS, *span.bounds(ReelSpin.created_at, ReelSpin.user_id))
            .group_by(ReelSpin.config_id, ReelSpin.source)
        )
        rows = (await self.session.execute(stmt)).all()
        return [Group(row[0], str(row[1]), *(int(value) for value in row[2:])) for row in rows]

    async def configs(self, ids: set[int]) -> dict[int, ReelConfig]:
        found = await self.session.scalars(select(ReelConfig).where(ReelConfig.id.in_(ids)))
        return {config.id: config for config in found}

    async def players(self, span: Span) -> int:
        stmt = select(func.count(distinct(ReelSpin.user_id))).where(
            PLAYERS, *span.bounds(ReelSpin.created_at, ReelSpin.user_id)
        )
        return int(await self.session.scalar(stmt) or 0)

    async def drawn(self, span: Span) -> dict[tuple[str, int, str], int]:
        """How many times each prize came out, by (kind, amount, the kind of try)."""
        what = (ReelSpin.kind, ReelSpin.amount, ReelSpin.source)
        stmt = (
            select(*what, func.count())
            .where(PLAYERS, *span.bounds(ReelSpin.created_at, ReelSpin.user_id))
            .group_by(*what)
        )
        rows = (await self.session.execute(stmt)).all()
        return {(str(kind), int(n), str(source)): int(count) for kind, n, source, count in rows}

    async def gears(self, span: Span, every: int) -> Gears:
        """`every`: how many gears a round has."""
        used = ReelSpin.round_of.is_not(None)
        stmt = select(
            total(case((ReelSpin.offers.is_(True), 1), else_=0)),
            total(case((used, 1), else_=0)),
            total(case((used, ReelSpin.gears), else_=0)),
            total(case((and_(used, ReelSpin.gears >= every), 1), else_=0)),
            total(case((ReelSpin.added.is_(True), 1), else_=0)),
        ).where(PLAYERS, *span.bounds(ReelSpin.created_at, ReelSpin.user_id))
        return Gears(*(int(value) for value in (await self.session.execute(stmt)).one()))

    async def shut(self, span: Span) -> dict[str, int]:
        """The spins that had a prize closed, by why («cap», «fund», «archive»)."""
        why = func.json_each(ReelSpin.shut).table_valued("value", name="why")
        stmt = (
            select(why.c.value, func.count(distinct(ReelSpin.play_id)))
            .select_from(ReelSpin)
            .join(why, true())
            .where(PLAYERS, *span.bounds(ReelSpin.created_at, ReelSpin.user_id))
            .group_by(why.c.value)
        )
        return {str(name): int(count) for name, count in (await self.session.execute(stmt)).all()}

    async def refusals(self, first_day: str) -> dict[str, int]:
        """The refused spins since the shop's day `first_day`, by the reason."""
        stmt = (
            select(ReelRefusal.reason, func.sum(ReelRefusal.count))
            .where(ReelRefusal.day >= first_day)
            .group_by(ReelRefusal.reason)
        )
        return {str(name): int(count) for name, count in (await self.session.execute(stmt)).all()}

    async def videos(self, span: Span) -> Videos:
        """Of the decks already settled; a video still waiting for the choice is in none."""
        kept = func.coalesce(GamePlay.deck_kept, 0)
        stmt = (
            select(
                total(case((ReelSpin.late.is_(False), kept), else_=0)),
                total(case((ReelSpin.late.is_(True), kept), else_=0)),
                total(GamePlay.deck_sold),
                total(ReelSpin.burned),
                total(NewbieChest.paid_tries),
            )
            .join(GamePlay, GamePlay.id == ReelSpin.play_id)
            .outerjoin(NewbieChest, NewbieChest.play_id == ReelSpin.play_id)
            .where(
                PLAYERS,
                ReelSpin.kind == "videos",
                *span.bounds(ReelSpin.created_at, ReelSpin.user_id),
            )
        )
        return Videos(*(int(value) for value in (await self.session.execute(stmt)).one()))

    async def chests(self, span: Span) -> tuple[int, int, int]:
        """The discounts that came as chests: (given, that sold anything, the tries paid; none for a
        chest from before the prices in tries)."""
        stmt = (
            select(func.count(), total(func.min(SaleChest.bought, 1)), total(SaleChest.paid_tries))
            .join(ReelSpin, ReelSpin.play_id == SaleChest.play_id)
            .where(PLAYERS, *span.bounds(ReelSpin.created_at, ReelSpin.user_id))
        )
        given, used, tries = (await self.session.execute(stmt)).one()
        return int(given), int(used), int(tries)

    async def coupons(self, span: Span) -> tuple[int, int]:
        """The 24-hour coupons: (given, used by a paid purchase)."""
        stmt = (
            select(func.count(), total(func.min(func.coalesce(PromoCode.uses, 0), 1)))
            .select_from(WonDiscount)
            .join(ReelSpin, ReelSpin.play_id == WonDiscount.play_id)
            .outerjoin(PromoCode, PromoCode.id == WonDiscount.promo_id)
            .where(PLAYERS, *span.bounds(ReelSpin.created_at, ReelSpin.user_id))
        )
        given, used = (await self.session.execute(stmt)).one()
        return int(given), int(used)

    async def dry(self, span: Span, least: int, gone_before: datetime) -> tuple[int, int, int]:
        """The spins with no win in a row, within the span: (the longest run, the players who had
        one of `least` or more, those of them who stopped on it: their last spin of all ends it and
        was before `gone_before`)."""
        return await play_runs.dry(self.session, _rows(span.without), span, least, gone_before)

    async def returned(
        self,
        now: datetime,
        since: datetime,
        days: tuple[int, int],
        without: frozenset[int] = frozenset(),
    ) -> tuple[int, int]:
        """The players whose first spin was after `since`: (those for whom `days[1]` days have passed,
        those of them who spun again)."""
        return await play_runs.returned(self.session, _rows(without), now, since, days)

    async def other_games(
        self, now: datetime, since: datetime, days: int, without: frozenset[int] = frozenset()
    ) -> tuple[int, int, int]:
        """What the same players played of the other games: (players whose first spin was after
        `since` and at least `days` days ago, their plays in the `days` days before it, after it)."""
        first = self._first(without)
        apart = func.julianday(GamePlay.created_at) - func.julianday(first.c.at)
        chosen = (first.c.at >= since, first.c.at <= now - timedelta(days=days))
        players = await self.session.scalar(select(func.count()).select_from(first).where(*chosen))
        stmt = (
            select(
                total(case((apart < 0, 1), else_=0)),
                total(case((apart >= 0, 1), else_=0)),
            )
            .select_from(first)
            .join(GamePlay, GamePlay.user_id == first.c.user_id)
            .where(*chosen, pool_plays(), apart >= -days, apart < days)
        )
        before, after = (await self.session.execute(stmt)).one()
        return int(players or 0), int(before), int(after)

    @staticmethod
    def _first(without: frozenset[int]):
        """Each player's first spin."""
        return (
            select(ReelSpin.user_id, func.min(ReelSpin.created_at).label("at"))
            .where(PLAYERS, *others(ReelSpin.user_id, without))
            .group_by(ReelSpin.user_id)
            .subquery()
        )
