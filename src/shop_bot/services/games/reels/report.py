"""The owner's report on «Барабаны»: what the spins of the last N days really gave, next to what the
settings they were made by promised (snapshot.py). Admins' spins are not counted. The bot shows all of
it; the owner's page (page.py) only the Figures, and the rest, long to count, is not counted for it.

- `tries`: for each kind of try: spins, those that won anything, stars, videos and tries won.
- `fact` and `plan`: one bought spin on average (PerSpin). A try won in the reels may be spent in
  another game and the other way round, so what comes back is worked out from the spin alone and
  not from the money: `cost`, the stars really paid for the spins, stands apart. The plan is by the
  weights: closed prizes make the fact lower, the gears higher.
- `stray`: how far from the plan chance alone may take the rate of so many bought spins, 95 times
  of 100.
- `prizes`: each prize's (kind, amount), and for each kind of try how many times it came out and
  how many it should have.
- `back`: the players who came back, of those whose first spin was in the last COHORT."""

from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timedelta, tzinfo
from math import sqrt

from shop_bot.db.models.reels import ReelPrize
from shop_bot.repos.reel_stats import Gears, Group, Returned, Videos
from shop_bot.repos.span import Span
from shop_bot.repos.uow import Uow
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.reels import gears
from shop_bot.services.games.reels.economics import average
from shop_bot.services.games.reels.snapshot import FIELDS

DAYS = (1, 7, 30)
DRY = 5  # so many spins with no win in a row are a long run
GONE = timedelta(days=1)  # a player with no spin for so long has stopped
COHORT = timedelta(days=30)
OTHER_DAYS = 7
SURE = 1.96  # standard deviations: 95 of 100 fall within


@dataclass(frozen=True)
class Tries:
    spins: int = 0
    hits: int = 0
    stars: int = 0
    videos: int = 0
    tries: int = 0


@dataclass(frozen=True)
class PerSpin:
    """What one bought spin gives on average."""

    worth: float  # in stars, a video at what a key of the secret room gave on average then
    tries: float  # won
    price: float  # of a try then, in stars

    @property
    def rate(self) -> float | None:
        """The share of the price that comes back, the won tries played out; None: they never end."""
        return self.worth / (1 - self.tries) / self.price if self.tries < 1 else None


@dataclass(frozen=True)
class Drawn:
    kind: str
    amount: int
    by: dict[str, tuple[int, float]]  # the kind of try -> (how many times, how many by the plan)


@dataclass(frozen=True)
class Figures:
    players: int
    tries: dict[str, Tries]
    cost: int
    fact: PerSpin | None
    plan: PerSpin | None
    stray: float | None
    prizes: list[Drawn]

    @property
    def spins(self) -> int:
        return sum(tries.spins for tries in self.tries.values())


@dataclass(frozen=True)
class Report(Figures):
    shut: dict[str, int]
    refusals: dict[str, int]
    videos: Videos
    chests: tuple[int, int, int]  # given, used, the stars paid
    coupons: tuple[int, int]  # given, used
    dry: tuple[int, int, int]  # the longest run, players with a long one, those who stopped on it
    next_day: Returned
    week: Returned
    other_games: tuple[int, int, int]  # players, plays before the first spin, plays after
    gears: Gears


@dataclass(frozen=True)
class _Config:
    """One row of the settings, ready to count with."""

    prizes: list[ReelPrize]
    key_stars: float
    price: int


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
            was.tries + g.tries,
        )
    return found


def _worth(groups: list[Group], configs: dict[int | None, _Config]) -> float:
    """What their spins won, in stars."""
    return sum(
        g.stars + (g.videos * configs[g.config_id].key_stars if g.config_id in configs else 0)
        for g in groups
    )


def _bought(groups: list[Group]) -> list[Group]:
    return [g for g in groups if g.source == BOUGHT]


def _spread(config: _Config) -> float:
    """The variance of what a bought spin of this table gives, a won try at what it gives on average."""
    one = average(config.prizes, BOUGHT)
    if one.tries >= 1:
        return 0.0
    mean = (one.stars + one.videos * config.key_stars) / (1 - one.tries)
    worth = {"stars": 1.0, "videos": config.key_stars, "tries": mean}
    given = [prize.amount * worth.get(prize.kind, 0.0) for prize in config.prizes]
    return sum(c * v * v for c, v in zip(one.chances, given, strict=True)) - mean * mean


def _stray(
    groups: list[Group], configs: dict[int | None, _Config], plan: PerSpin | None
) -> float | None:
    if plan is None or plan.tries >= 1:
        return None
    bought = [g for g in _bought(groups) if g.config_id in configs]
    total = sum(_spread(configs[g.config_id]) * g.spins for g in bought)
    return SURE * sqrt(max(total, 0)) / sum(g.spins for g in bought) / (1 - plan.tries) / plan.price


def _per_spin(
    groups: list[Group], configs: dict[int | None, _Config]
) -> tuple[PerSpin | None, PerSpin | None]:
    """(the fact, the plan) of a bought spin; each table's plan counts by the spins made under it."""
    bought = [g for g in _bought(groups) if g.config_id in configs]
    spins = sum(g.spins for g in bought)
    if not spins:
        return None, None
    price = sum(configs[g.config_id].price * g.spins for g in bought) / spins
    fact = PerSpin(_worth(bought, configs) / spins, sum(g.tries for g in bought) / spins, price)
    worth = tries = 0.0
    for g in bought:
        config = configs[g.config_id]
        one = average(config.prizes, BOUGHT)
        worth += (one.stars + one.videos * config.key_stars) * g.spins
        tries += one.tries * g.spins
    return fact, PerSpin(worth / spins, tries / spins, price)


def _expected(
    groups: list[Group], configs: dict[int | None, _Config]
) -> dict[tuple[str, int, str], float]:
    found: dict[tuple[str, int, str], float] = defaultdict(float)
    for g in groups:
        config = configs.get(g.config_id)
        if config is None:
            continue
        chances = average(config.prizes, g.source).chances
        for prize, chance in zip(config.prizes, chances, strict=True):
            if chance:
                found[prize.kind, prize.amount, g.source] += chance * g.spins
    return found


def _drawn(
    drawn: dict[tuple[str, int, str], int], expected: dict[tuple[str, int, str], float]
) -> list[Drawn]:
    by: dict[tuple[str, int], dict[str, tuple[int, float]]] = defaultdict(dict)
    for kind, amount, source in sorted(drawn.keys() | expected.keys()):
        key = kind, amount, source
        by[kind, amount][source] = drawn.get(key, 0), expected.get(key, 0.0)
    return [Drawn(kind, amount, sources) for (kind, amount), sources in by.items()]


async def money_of(uow: Uow, span: Span) -> tuple[list[Group], float, float]:
    """The spins of the span in groups, and what the bought ones won in stars, and what all did."""
    groups = await uow.reels.stats.groups(span)
    configs = await _configs(uow, groups)
    return groups, _worth(_bought(groups), configs), _worth(groups, configs)


async def figures(uow: Uow, span: Span) -> Figures:
    groups = await uow.reels.stats.groups(span)
    configs = await _configs(uow, groups)
    fact, plan = _per_spin(groups, configs)
    return Figures(
        players=await uow.reels.stats.players(span),
        tries=_tries(groups),
        cost=sum(g.cost for g in groups),
        fact=fact,
        plan=plan,
        stray=_stray(groups, configs, plan),
        prizes=_drawn(await uow.reels.stats.drawn(span), _expected(groups, configs)),
    )


async def report(
    uow: Uow, days: int, now: datetime, tz: tzinfo, without: frozenset[int] = frozenset()
) -> Report:
    """The report of the `days` days before `now` (UTC, aware); `tz` is the shop's;
    `without`: the admins."""
    utc = now.replace(tzinfo=None)
    span = Span(utc - timedelta(days=days), utc, without)
    stats = uow.reels.stats
    first_day = (now - timedelta(days=days - 1)).astimezone(tz).strftime("%Y-%m-%d")
    since = utc - COHORT
    return Report(
        **vars(await figures(uow, span)),
        shut=await stats.shut(span),
        refusals=await stats.refusals(first_day),
        videos=await stats.videos(span),
        chests=await stats.chests(span),
        coupons=await stats.coupons(span),
        dry=await stats.dry(span, DRY, utc - GONE),
        next_day=await stats.returned(utc, since, (1, 2), without),
        week=await stats.returned(utc, since, (1, 7), without),
        other_games=await stats.other_games(utc, since, OTHER_DAYS, without),
        gears=await stats.gears(span, gears.ALL),
    )
