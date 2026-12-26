"""The owner's report on the secret room: what a key really gave next to what the wheel's sectors
promise (plan.py), and where the spent keys came from. Spins from before the record of the settings
(record.py) and the admins' are in no number.

`plan` is by the owner's sectors; `due` by the sectors open in each spin: the big ones are closed to
who paid little (room.py). Chance is measured from `due`.

A key has no name of its own, so where a spent one came from is a convention: the oldest key of the
player goes first (`origins`)."""

from collections import Counter, defaultdict, deque
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from shop_bot.repos.room_stats import KeyMove, RoomGroup
from shop_bot.repos.span import Span
from shop_bot.repos.uow import Uow
from shop_bot.services.games.plan import COHORT, Due, Mean, Returned, mean_of, sure
from shop_bot.services.games.room import FREE_CAP, small_only

UNKNOWN = "unknown"  # a key the ledger does not know of


@dataclass(frozen=True)
class RoomFigures:
    spins: int
    limited: int  # of them, those with the big sectors closed
    stars: int
    plan: float  # the stars of a key, on average
    due: float
    reach: float  # how far from `due` chance alone may take the average, 95 times of 100
    sectors: dict[int, Due]  # by the stars they give

    @property
    def fact(self) -> float:
        return self.stars / self.spins if self.spins else 0.0

    @property
    def early(self) -> bool:
        """Chance alone may move the average by more than half of what is due."""
        return not self.spins or self.reach > self.due / 2

    @property
    def odd(self) -> int:
        """1: more than chance explains, −1: less, 0: within it or too early."""
        apart = self.fact - self.due
        return 0 if self.early or abs(apart) <= self.reach else 1 if apart > 0 else -1


def _chances(config: dict[str, Any], limited: bool) -> dict[int, float]:
    """The chance of each number of stars, by the settings."""
    sectors = [(stars, max(weight, 0)) for _, stars, weight in config["sectors"]]
    weights = [weight for _, weight in sectors]
    if limited:
        weights = small_only(sectors, int(config["settings"][FREE_CAP]))
    whole = sum(weights)
    found: dict[int, float] = defaultdict(float)
    for (stars, _), weight in zip(sectors, weights, strict=True):
        found[stars] += weight / whole if whole else 0.0
    return dict(found)


def _mean(chances: dict[int, float]) -> Mean:
    return mean_of(list(chances.values()), list(chances), [0] * len(chances))


def figures_of(groups: Sequence[RoomGroup], configs: dict[int, dict[str, Any]]) -> RoomFigures:
    came: dict[int, int] = defaultdict(int)
    due: dict[int, float] = defaultdict(float)
    variance: dict[int, float] = defaultdict(float)
    tables: Counter[tuple[int, bool]] = Counter()
    for g in groups:
        came[g.stars] += g.spins
        tables[g.config_id, g.limited] += g.spins
    plan = owed = spread = 0.0
    for (config_id, limited), spins in tables.items():
        chances = _chances(configs[config_id], limited)
        mean = _mean(chances)
        plan += _mean(_chances(configs[config_id], limited=False)).worth * spins
        owed += mean.worth * spins
        spread += mean.spread * spins
        for stars, chance in chances.items():
            due[stars] += chance * spins
            variance[stars] += chance * (1 - chance) * spins
    spins = sum(tables.values())
    each = max(spins, 1)
    listed = sorted(stars for stars in due.keys() | came.keys() if due[stars] or came[stars])
    return RoomFigures(
        spins=spins,
        limited=sum(g.spins for g in groups if g.limited),
        stars=sum(g.stars * g.spins for g in groups),
        plan=plan / each,
        due=owed / each,
        reach=sure(spread) / each,
        sectors={stars: Due(came[stars], due[stars], variance[stars]) for stars in listed},
    )


async def figures(uow: Uow, span: Span, config_id: int | None = None) -> RoomFigures:
    """The spins of the span; `config_id`: only those by these settings."""
    groups = await uow.play_draws.room_stats.groups(span, config_id)
    return figures_of(groups, await uow.play_draws.stats.configs({g.config_id for g in groups}))


def origins(moves: Iterable[KeyMove], spins: set[int]) -> dict[str, int]:
    """Where the keys spent on these `spins` came from: the kind of the game they were won in, or
    the kind of the move that gave them («streak», «opening»: the balance the ledger began with, …).
    `moves`: each player's whole ledger in its order. A key taken back or spent is the oldest one."""
    found: Counter[str] = Counter()
    held: dict[int, deque[list[Any]]] = defaultdict(deque)  # [where from, how many are left]
    for move in moves:
        keys = held[move.user_id]
        if move.amount > 0:
            keys.append([move.game or move.kind, move.amount])
            continue
        for _ in range(-move.amount):
            origin = keys[0][0] if keys else UNKNOWN
            if keys:
                keys[0][1] -= 1
                if not keys[0][1]:
                    keys.popleft()
            if move.kind == "room" and move.ref in spins:
                found[origin] += 1
    return dict(found.most_common())


async def key_origins(uow: Uow, span: Span) -> dict[str, int]:
    return origins(
        await uow.play_draws.room_stats.key_moves(span),
        await uow.play_draws.room_stats.spent_in(span),
    )


async def returned(uow: Uow, now: datetime, without: frozenset[int]) -> tuple[Returned, Returned]:
    """Who spun again on the next day and within the week, of those whose first spin was within
    COHORT and after the record began. `now`: naive UTC."""
    stats, began = uow.play_draws.room_stats, await uow.play_draws.room_stats.first_at()
    since = max(now - COHORT, began or now)
    next_day = await stats.returned(now, since, (1, 2), without)
    return Returned(*next_day), Returned(*await stats.returned(now, since, (1, 7), without))
