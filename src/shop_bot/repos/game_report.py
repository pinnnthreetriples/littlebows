"""What the plays of one game add up to, for the owner's report (services/games/report.py), read
from the plays and their records (db/models/play_stats.py). A play made before the records has none
and is not counted, nor is an admin's: it is his check of the game. Times are naive UTC.

The questions and their answers are those of «Барабаны» (repos/reel_stats.py), so the games compare."""

from dataclasses import dataclass
from datetime import datetime, timedelta
from functools import partial

from sqlalchemy import ColumnElement, Text, and_, case, cast, distinct, exists, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.discounts import WonDiscount
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.play_stats import GameConfig, GameEvent, GameRefusal, PlayStat
from shop_bot.db.models.sale import SaleChest
from shop_bot.db.models.shop import PromoCode
from shop_bot.repos.span import Span

PLAYERS: ColumnElement[bool] = PlayStat.admin.is_(False)
WON = or_(GamePlay.videos_count > 0, GamePlay.tries_count > 0, GamePlay.discount_pct > 0)


@dataclass(frozen=True)
class Group:
    """The plays with the same numbers, kind of try, odds and prize. `run`: which stretch of plays
    on one set of numbers it is (numbers put back later are a new one), `since` its first of them."""

    run: int
    since: datetime
    config_id: int
    source: str
    weights: str  # the JSON of PlayStat.weights
    prize_id: int | None
    plays: int
    hits: int
    cost: int
    videos: int
    tries: int


@dataclass(frozen=True)
class Videos:
    """What became of the won videos: kept, sent as nobody chose, sold for keys."""

    kept: int
    late: int
    sold: int


@dataclass(frozen=True)
class Returned:
    """`came` of the `players` whose first play was long enough ago to tell."""

    players: int
    came: int


@dataclass(frozen=True)
class Visits:
    """From the page's events: how many times the game's screen was opened, its games finished and
    left (begun and never finished, the page closed too), how long a finished one took on average,
    ms, and how many times it said what was missing («stars», «keys»)."""

    visits: int
    finished: int
    left: int
    average_ms: int
    short: dict[str, int]


def _sum(value) -> ColumnElement[int]:
    return func.coalesce(func.sum(value), 0)


class GameReportRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    @staticmethod
    def _plays(game_id: int, span: Span) -> tuple[ColumnElement[bool], ...]:
        """The game's recorded plays of the span; the statement joins PlayStat."""
        return (
            PLAYERS,
            GamePlay.game_id == game_id,
            *span.bounds(GamePlay.created_at, GamePlay.user_id),
        )

    async def groups(self, game_id: int, span: Span) -> list[Group]:
        before = func.lag(PlayStat.config_id).over(order_by=GamePlay.id)
        turn = case((before == PlayStat.config_id, 0), else_=1)
        turns = (
            select(PlayStat.play_id, turn.label("turn"))
            .join(GamePlay, GamePlay.id == PlayStat.play_id)
            .where(*self._plays(game_id, span))
            .subquery()
        )
        runs = select(
            turns.c.play_id, func.sum(turns.c.turn).over(order_by=turns.c.play_id).label("run")
        ).subquery()
        by = (
            runs.c.run,
            PlayStat.config_id,
            GamePlay.source,
            cast(PlayStat.weights, Text),
            GamePlay.prize_id,
        )
        stmt = (
            select(
                *by,
                func.min(GamePlay.created_at),
                func.count(),
                _sum(case((WON, 1), else_=0)),
                _sum(PlayStat.cost),
                _sum(GamePlay.videos_count),
                _sum(GamePlay.tries_count),
            )
            .join(PlayStat, PlayStat.play_id == GamePlay.id)
            .join(runs, runs.c.play_id == GamePlay.id)
            .group_by(*by)
        )
        rows = (await self.session.execute(stmt)).all()
        return [
            Group(run, since, config, str(source), str(weights), prize, *map(int, sums))
            for run, config, source, weights, prize, since, *sums in rows
        ]

    async def configs(self, ids: set[int]) -> dict[int, GameConfig]:
        found = await self.session.scalars(select(GameConfig).where(GameConfig.id.in_(ids)))
        return {config.id: config for config in found}

    async def players(self, game_id: int, span: Span) -> int:
        stmt = (
            select(func.count(distinct(GamePlay.user_id)))
            .join(PlayStat, PlayStat.play_id == GamePlay.id)
            .where(*self._plays(game_id, span))
        )
        return int(await self.session.scalar(stmt) or 0)

    async def capped(self, game_id: int, span: Span) -> dict[str, int]:
        """The plays a hidden limit changed, by the limits (`GamePlay.capped`)."""
        stmt = (
            select(GamePlay.capped, func.count())
            .join(PlayStat, PlayStat.play_id == GamePlay.id)
            .where(*self._plays(game_id, span), GamePlay.capped != "")
            .group_by(GamePlay.capped)
        )
        return {str(name): int(n) for name, n in (await self.session.execute(stmt)).all()}

    async def refusals(self, kind: str, span: Span) -> dict[str, int]:
        stmt = (
            select(GameRefusal.reason, func.count())
            .where(
                GameRefusal.game == kind, *span.bounds(GameRefusal.created_at, GameRefusal.user_id)
            )
            .group_by(GameRefusal.reason)
        )
        return {str(name): int(n) for name, n in (await self.session.execute(stmt)).all()}

    async def videos(self, game_id: int, span: Span) -> Videos:
        """Of the choices already made; a video still waiting for one is in none."""
        # The videos bought with the newbie's other chests are in `deck_kept` too: they were not won.
        won = GamePlay.videos_count - func.coalesce(GamePlay.deck_sold, 0)
        kept = func.max(func.min(func.coalesce(GamePlay.deck_kept, 0), won), 0)
        stmt = (
            select(
                _sum(case((PlayStat.late.is_(False), kept), else_=0)),
                _sum(case((PlayStat.late.is_(True), kept), else_=0)),
                _sum(GamePlay.deck_sold),
            )
            .join(PlayStat, PlayStat.play_id == GamePlay.id)
            .where(*self._plays(game_id, span))
        )
        return Videos(*(int(value) for value in (await self.session.execute(stmt)).one()))

    async def chests(self, game_id: int, span: Span) -> tuple[int, int, int]:
        """The discounts that came as chests: (given, that sold anything, the stars paid)."""
        stmt = (
            select(func.count(), _sum(func.min(SaleChest.bought, 1)), _sum(SaleChest.paid))
            .join(GamePlay, GamePlay.id == SaleChest.play_id)
            .join(PlayStat, PlayStat.play_id == GamePlay.id)
            .where(*self._plays(game_id, span))
        )
        given, used, stars = (await self.session.execute(stmt)).one()
        return int(given), int(used), int(stars)

    async def coupons(self, game_id: int, span: Span) -> tuple[int, int]:
        """The 24-hour coupons: (given, used by a paid purchase)."""
        stmt = (
            select(func.count(), _sum(func.min(func.coalesce(PromoCode.uses, 0), 1)))
            .select_from(WonDiscount)
            .join(GamePlay, GamePlay.id == WonDiscount.play_id)
            .join(PlayStat, PlayStat.play_id == GamePlay.id)
            .outerjoin(PromoCode, PromoCode.id == WonDiscount.promo_id)
            .where(*self._plays(game_id, span))
        )
        given, used = (await self.session.execute(stmt)).one()
        return int(given), int(used)

    async def dry(
        self, game_id: int, span: Span, least: int, gone_before: datetime
    ) -> tuple[int, int, int]:
        """The plays with no win in a row, within the span: (the longest run, the players who had
        one of `least` or more, those of them who stopped on it: their last play of the game ends
        it and was before `gone_before`)."""
        won = case((WON, 1), else_=0)
        plays = (
            select(
                GamePlay.user_id,
                GamePlay.id.label("play_id"),
                won.label("won"),
                func.sum(won)
                .over(partition_by=GamePlay.user_id, order_by=GamePlay.id)
                .label("block"),
            )
            .join(PlayStat, PlayStat.play_id == GamePlay.id)
            .where(*self._plays(game_id, span))
            .subquery()
        )
        runs = (
            select(
                plays.c.user_id, func.count().label("n"), func.max(plays.c.play_id).label("ends")
            )
            .where(plays.c.won == 0)
            .group_by(plays.c.user_id, plays.c.block)
            .subquery()
        )
        last = (
            select(
                GamePlay.user_id,
                func.max(GamePlay.id).label("play_id"),
                func.max(GamePlay.created_at).label("at"),
            )
            .where(GamePlay.game_id == game_id)
            .group_by(GamePlay.user_id)
            .subquery()
        )
        long = runs.c.n >= least
        left = and_(long, runs.c.ends == last.c.play_id, last.c.at < gone_before)
        stmt = select(
            func.coalesce(func.max(runs.c.n), 0),
            func.count(distinct(case((long, runs.c.user_id)))),
            func.count(distinct(case((left, runs.c.user_id)))),
        ).join(last, last.c.user_id == runs.c.user_id)
        longest, had, stopped = (await self.session.execute(stmt)).one()
        return int(longest), int(had), int(stopped)

    async def returned(
        self, game_id: int, now: datetime, since: datetime, days: tuple[int, int]
    ) -> Returned:
        """The players whose first play of the game was after `since`: how many played it again from
        `days[0]` to `days[1]` days after (24 hours each), of those for whom that time has passed."""
        first = (
            select(GamePlay.user_id, func.min(GamePlay.created_at).label("at"))
            .outerjoin(PlayStat, PlayStat.play_id == GamePlay.id)
            .where(GamePlay.game_id == game_id, func.coalesce(PlayStat.admin, False).is_(False))
            .group_by(GamePlay.user_id)
            .subquery()
        )
        apart = func.julianday(GamePlay.created_at) - func.julianday(first.c.at)
        again = exists().where(
            GamePlay.user_id == first.c.user_id,
            GamePlay.game_id == game_id,
            apart >= days[0],
            apart < days[1],
        )
        stmt = select(func.count(), _sum(case((again, 1), else_=0))).where(
            first.c.at >= since, first.c.at <= now - timedelta(days=days[1])
        )
        players, came = (await self.session.execute(stmt)).one()
        return Returned(int(players), int(came))

    async def visits(self, game: str, span: Span) -> Visits:
        """`game`: the page's own word for it («wheel», «sapper», «room»)."""
        prop = partial(func.json_extract, GameEvent.props)
        here, mine = prop("$.scene") == game, prop("$.game") == game
        done = and_(GameEvent.name == "game_finish", mine)
        when = span.bounds(GameEvent.created_at, GameEvent.user_id)
        stmt = select(
            _sum(case((and_(GameEvent.name == "scene_view", here), 1), else_=0)),
            _sum(case((and_(GameEvent.name == "game_start", mine), 1), else_=0)),
            _sum(case((done, 1), else_=0)),
            func.coalesce(func.avg(case((done, prop("$.ms")))), 0),
        ).where(*when)
        opened, begun, finished, ms = map(int, (await self.session.execute(stmt)).one())
        what = prop("$.what")
        short = select(what, func.count()).where(GameEvent.name == "short_open", here, *when)
        rows = (await self.session.execute(short.group_by(what))).all()
        missing = {str(name): int(n) for name, n in rows}
        return Visits(opened, finished, max(begun - finished, 0), ms, missing)
