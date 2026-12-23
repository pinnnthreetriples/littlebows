"""The owner's report on the wheel or «Сапёр»: what the plays of the last N days really gave, next
to what the numbers they were made with promised (journal.py). The same questions, and the same
answers, as the report on «Барабаны», so the games can be compared. Admins' plays are not counted.

- `tries`: for each kind of try: plays, the share that won anything, videos and tries won.
- `cost`, `worth`: the stars paid for the bought tries (a pack's price is shared by its tries), and
  what they won, a video at what a key of the secret room was to give on average then. `rate`:
  worth / cost; `plan`: the return each set of numbers was to give, by the stars paid under it. A
  bought try won in the game costs nothing and its win counts, so both include the chain.
- `prizes`: each prize, how many times it came out and how many it should have, by the odds of
  every single draw: the limits, the scenarios and the corrections are in it.
- `edits`: the same plays in stretches between the edits of the numbers, the newest first.
- `back`: the players who came back, of those whose first play was in the last COHORT."""

import json
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timedelta

from shop_bot.db.models.play_stats import GameConfig
from shop_bot.repos.game_report import Group, Returned, Videos, Visits
from shop_bot.repos.span import Span
from shop_bot.repos.uow import Uow
from shop_bot.services.games.policy import BOUGHT

DAYS = (1, 7, 30)
DRY = 5  # so many plays with no win in a row are a long run
GONE = timedelta(days=1)  # a player with no play for so long has stopped
COHORT = timedelta(days=30)
EDITS = 4  # the sets of numbers shown
PAGE_WORDS = {"mines": "sapper"}  # the page's word for a game, where it is not the game's kind

# What a prize gives: (videos, tries, discount, coupon). Two prizes that give the same are one.
Prize = tuple[int, int, int, bool]


@dataclass(frozen=True)
class Tries:
    plays: int = 0
    hits: int = 0
    videos: int = 0
    tries: int = 0


@dataclass(frozen=True)
class Drawn:
    prize: Prize
    count: int
    expected: float


@dataclass(frozen=True)
class Money:
    cost: int = 0
    worth: float = 0.0
    plan: float | None = None

    @property
    def rate(self) -> float | None:
        return self.worth / self.cost if self.cost else None


@dataclass(frozen=True)
class Edit:
    """The plays in a row on one set of the owner's numbers, the first of them at `since` (UTC)."""

    since: datetime
    plays: int
    hits: int
    money: Money


@dataclass(frozen=True)
class Hats:
    """«Сапёр»: the games the page told of, the hats opened, the games left before the end, and
    the hats (0…8) opened first."""

    games: int
    opened: int
    unfinished: int
    first: dict[str, int]


@dataclass(frozen=True)
class Report:
    players: int
    tries: dict[str, Tries]
    money: Money
    prizes: list[Drawn]
    edits: list[Edit]
    capped: dict[str, int]
    refusals: dict[str, int]
    videos: Videos
    chests: tuple[int, int, int]  # given, used, the stars paid
    coupons: tuple[int, int]  # given, used
    dry: tuple[int, int, int]  # the longest run, players with a long one, those who stopped on it
    next_day: Returned
    week: Returned
    visits: Visits
    hats: Hats | None

    @property
    def plays(self) -> int:
        return sum(tries.plays for tries in self.tries.values())


def _tries(groups: list[Group]) -> dict[str, Tries]:
    found: dict[str, Tries] = {}
    for g in groups:
        was = found.get(g.source, Tries())
        found[g.source] = Tries(
            was.plays + g.plays,
            was.hits + g.hits,
            was.videos + g.videos,
            was.tries + g.tries,
        )
    return found


def _money(groups: list[Group], configs: dict[int, GameConfig]) -> Money:
    worth = planned = 0.0
    cost = weighed = 0
    for g in groups:
        if g.source != BOUGHT:
            continue
        plan = configs[g.config_id].data["plan"]
        cost += g.cost
        worth += g.videos * plan["key"]
        if plan["rtp"] is not None:
            planned += plan["rtp"] * g.cost
            weighed += g.cost
    return Money(cost, worth, planned / weighed if weighed else None)


def _described(config: GameConfig) -> dict[int, Prize]:
    return {
        p["id"]: (p["videos"], p["tries"], p["discount"], p["coupon"])
        for p in config.data["prizes"]
    }


def _prizes(groups: list[Group], configs: dict[int, GameConfig]) -> list[Drawn]:
    counts: dict[Prize, int] = defaultdict(int)
    expected: dict[Prize, float] = defaultdict(float)
    known = {key: _described(config) for key, config in configs.items()}
    for g in groups:
        prizes, weights = known[g.config_id], json.loads(g.weights)
        if g.prize_id in prizes:
            counts[prizes[g.prize_id]] += g.plays
        total = sum(weights.values())
        for prize_id, weight in weights.items():
            if weight > 0 and int(prize_id) in prizes:
                expected[prizes[int(prize_id)]] += g.plays * weight / total
    return [Drawn(p, counts[p], expected[p]) for p in sorted(counts.keys() | expected.keys())]


def _edits(groups: list[Group], configs: dict[int, GameConfig]) -> list[Edit]:
    runs: dict[int, list[Group]] = defaultdict(list)
    for g in groups:
        runs[g.run].append(g)
    return [
        Edit(
            min(g.since for g in runs[run]),
            sum(g.plays for g in runs[run]),
            sum(g.hits for g in runs[run]),
            _money(runs[run], configs),
        )
        for run in sorted(runs, reverse=True)[:EDITS]
    ]


async def _hats(uow: Uow, game_id: int, span: Span) -> Hats | None:
    games, opened, first = await uow.reports.room.hats(game_id, span)
    if not games:
        return None
    return Hats(games, opened, await uow.reports.room.unfinished(game_id, span), first)


async def report(uow: Uow, game_id: int, kind: str, days: int, now: datetime) -> Report:
    """The report of the `days` days before `now` (naive UTC) on the game `game_id` of `kind`."""
    span = Span(now - timedelta(days=days), now)
    repo = uow.reports.game
    groups = await repo.groups(game_id, span)
    configs = await repo.configs({g.config_id for g in groups})
    since = now - COHORT
    return Report(
        players=await repo.players(game_id, span),
        tries=_tries(groups),
        money=_money(groups, configs),
        prizes=_prizes(groups, configs),
        edits=_edits(groups, configs),
        capped=await repo.capped(game_id, span),
        refusals=await repo.refusals(kind, span),
        videos=await repo.videos(game_id, span),
        chests=await repo.chests(game_id, span),
        coupons=await repo.coupons(game_id, span),
        dry=await repo.dry(game_id, span, DRY, now - GONE),
        next_day=await repo.returned(game_id, now, since, (1, 2)),
        week=await repo.returned(game_id, now, since, (1, 7)),
        visits=await repo.visits(PAGE_WORDS.get(kind, kind), span),
        hats=await _hats(uow, game_id, span),
    )
