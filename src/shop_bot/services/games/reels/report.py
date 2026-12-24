"""The owner's report on «Барабаны»: what the spins of the last N days really gave, next to what the
settings they were made by promised (snapshot.py). Admins' spins are not counted.

- `tries`: for each kind of try: spins, the share that won anything, stars and videos won.
- `cost`, `worth`: the stars really paid for the spins; what bought tries won, a video at what a key
  of the secret room gave on average then. `rate`: worth / cost, and `plan`: the same by the weights.
  A bought try won in the reels costs nothing and its win counts, so both include the chain. Prizes
  closed by the limits, the fund or an empty archive make the fact lower than the plan.
- `prizes`: each prize's (kind, amount), how many times it came out and how many it should have.
- `back`: the players who came back, of those whose first spin was in the last COHORT."""

from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timedelta, tzinfo

from shop_bot.db.models.reels import ReelPrize
from shop_bot.repos.reel_stats import Group, Returned, Videos
from shop_bot.repos.span import Span
from shop_bot.repos.uow import Uow
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.reels.economics import average, returned
from shop_bot.services.games.reels.snapshot import FIELDS

DAYS = (1, 7, 30)
DRY = 5  # so many spins with no win in a row are a long run
GONE = timedelta(days=1)  # a player with no spin for so long has stopped
COHORT = timedelta(days=30)
OTHER_DAYS = 7


@dataclass(frozen=True)
class Tries:
    spins: int = 0
    hits: int = 0
    stars: int = 0
    videos: int = 0


@dataclass(frozen=True)
class Drawn:
    kind: str
    amount: int
    count: int
    expected: float


@dataclass(frozen=True)
class Report:
    players: int
    tries: dict[str, Tries]
    cost: int
    worth: float
    plan: float | None
    prizes: list[Drawn]
    shut: dict[str, int]
    refusals: dict[str, int]
    videos: Videos
    chests: tuple[int, int, int]  # given, used, the stars paid
    coupons: tuple[int, int]  # given, used
    dry: tuple[int, int, int]  # the longest run, players with a long one, those who stopped on it
    next_day: Returned
    week: Returned
    other_games: tuple[int, int, int]  # players, plays before the first spin, plays after

    @property
    def spins(self) -> int:
        return sum(tries.spins for tries in self.tries.values())

    @property
    def rate(self) -> float | None:
        return self.worth / self.cost if self.cost else None


@dataclass(frozen=True)
class _Config:
    """One row of the settings, ready to count with."""

    prizes: list[ReelPrize]
    key_stars: float
    price: int

    def plan(self) -> float | None:
        return returned(average(self.prizes, BOUGHT), self.key_stars, self.price)


async def _configs(uow: Uow, groups: list[Group]) -> dict[int | None, _Config]:
    ids = {group.config_id for group in groups if group.config_id is not None}
    found: dict[int | None, _Config] = {}
    for key, config in (await uow.reels.stats.configs(ids)).items():
        rows = [ReelPrize(**{f: row[f] for f in FIELDS}) for row in config.prizes]
        found[key] = _Config(rows, config.key_stars, config.price)
    return found


def _tries(groups: list[Group]) -> dict[str, Tries]:
    found: dict[str, Tries] = {}
    for g in groups:
        was = found.get(g.source, Tries())
        found[g.source] = Tries(
            was.spins + g.spins,
            was.hits + g.hits,
            was.stars + g.stars,
            was.videos + g.videos,
        )
    return found


def _money(groups: list[Group], configs: dict[int | None, _Config]) -> tuple[float, float | None]:
    """(what bought tries won, the planned return: each table's by the stars paid under it)."""
    worth = planned = 0.0
    weighed = 0
    for g in groups:
        if g.source != BOUGHT:
            continue
        config = configs.get(g.config_id)
        worth += g.stars + (g.videos * config.key_stars if config else 0)
        plan = config.plan() if config else None
        if plan is not None:
            planned += plan * g.cost
            weighed += g.cost
    return worth, planned / weighed if weighed else None


def _expected(
    groups: list[Group], configs: dict[int | None, _Config]
) -> dict[tuple[str, int], float]:
    found: dict[tuple[str, int], float] = defaultdict(float)
    for g in groups:
        config = configs.get(g.config_id)
        if config is None:
            continue
        chances = average(config.prizes, g.source).chances
        for prize, chance in zip(config.prizes, chances, strict=True):
            found[prize.kind, prize.amount] += chance * g.spins
    return found


async def money_of(uow: Uow, span: Span) -> tuple[list[Group], float]:
    """The spins of the span in groups, and what the bought ones won in stars."""
    groups = await uow.reels.stats.groups(span)
    worth, _plan = _money(groups, await _configs(uow, groups))
    return groups, worth


async def report(
    uow: Uow, days: int, now: datetime, tz: tzinfo, without: frozenset[int] = frozenset()
) -> Report:
    """The report of the `days` days before `now` (UTC, aware); `tz` is the shop's;
    `without`: the admins."""
    utc = now.replace(tzinfo=None)
    span = Span(utc - timedelta(days=days), utc, without)
    stats = uow.reels.stats
    groups = await stats.groups(span)
    configs = await _configs(uow, groups)
    worth, plan = _money(groups, configs)
    drawn, expected = await stats.drawn(span), _expected(groups, configs)
    prizes = [
        Drawn(kind, amount, drawn.get((kind, amount), 0), expected.get((kind, amount), 0.0))
        for kind, amount in sorted(drawn.keys() | {k for k, n in expected.items() if n > 0})
    ]
    first_day = (now - timedelta(days=days - 1)).astimezone(tz).strftime("%Y-%m-%d")
    since = utc - COHORT
    return Report(
        players=await stats.players(span),
        tries=_tries(groups),
        cost=sum(g.cost for g in groups),
        worth=worth,
        plan=plan,
        prizes=prizes,
        shut=await stats.shut(span),
        refusals=await stats.refusals(first_day),
        videos=await stats.videos(span),
        chests=await stats.chests(span),
        coupons=await stats.coupons(span),
        dry=await stats.dry(span, DRY, utc - GONE),
        next_day=await stats.returned(utc, since, (1, 2), without),
        week=await stats.returned(utc, since, (1, 7), without),
        other_games=await stats.other_games(utc, since, OTHER_DAYS, without),
    )
