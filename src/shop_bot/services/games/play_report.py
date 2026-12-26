"""The owner's report on the wheel and «Сапёр»: what the plays really gave, next to what they should
have (plan.py), from the record of each draw (record.py). Plays from before the record and the
admins' are in no number.

A bought play is told in stars: a video is worth what a key of the secret room gave on average then,
kept or sold; a discount gives nothing. That is not the return of the tab «ДЕНЬГИ», which divides
the stars the keys really brought by the same plays: over a long time they come to the same, over a
short one it moves with the luck in the room. Three shares of a try's price (`Back`):

- `fact`: what the bought plays gave;
- `plan`: what the owner's settings promise, by the weights for bought tries;
- `due`: what the very draws promised, after the week's correction, the kinder first plays and what
  the archive could not pay out. Chance is measured from here."""

from collections import defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any, NamedTuple

from shop_bot.repos.play_stats import Group
from shop_bot.repos.span import Span
from shop_bot.repos.uow import Uow
from shop_bot.services.games.plan import (
    COHORT,
    DRY,
    GONE,
    Batch,
    Due,
    Mean,
    Returned,
    mean_of,
    per_spin,
    stray,
)
from shop_bot.services.games.policy import BOUGHT

SOURCES = (BOUGHT, "free", "bonus")
ALL = "all"
PRICE = "game_try_price_stars"


class Gives(NamedTuple):
    """What a prize gives: two prizes that give the same are one line of the report, and an edited
    or deleted one stays what it was."""

    videos: int = 0
    tries: int = 0
    discount: int = 0
    coupon: bool = False


@dataclass(frozen=True)
class Side:
    """The plays on one kind of try: how many, those that won anything, what they won."""

    plays: int = 0
    wins: int = 0
    videos: int = 0
    tries: int = 0


@dataclass(frozen=True)
class Back:
    """What a bought play gave back, in shares of its price (None: the won tries never end).
    `reach`: how far from `due` chance alone may take the fact, 95 times of 100."""

    fact: float | None
    plan: float | None
    due: float | None
    reach: float | None

    @property
    def early(self) -> bool:
        """Chance alone may move the fact by more than half of what is due: nothing to judge by."""
        if self.fact is None or self.due is None or self.reach is None:
            return True
        return self.reach > self.due / 2

    @property
    def odd(self) -> int:
        """1: more than chance explains, −1: less, 0: within it or too early."""
        if self.early or self.fact is None or self.due is None or self.reach is None:
            return 0
        apart = self.fact - self.due
        return 0 if abs(apart) <= self.reach else 1 if apart > 0 else -1


@dataclass(frozen=True)
class Figures:
    sides: dict[str, Side]
    back: Back | None  # None: no bought plays
    prizes: dict[str, dict[Gives, Due]]  # by the kind of try, and of them all under ALL
    unpaid: int  # the plays drawn while the archive could not pay some prize out

    @property
    def plays(self) -> int:
        return sum(side.plays for side in self.sides.values())

    @property
    def wins(self) -> int:
        return sum(side.wins for side in self.sides.values())


@dataclass(frozen=True)
class Odds:
    """The plays drawn by the same weights from the same settings, for one kind of try."""

    config: dict[str, Any]
    source: str
    weights: dict[str, int]
    groups: list[Group]

    @property
    def plays(self) -> int:
        return sum(group.plays for group in self.groups)

    @property
    def gives(self) -> dict[int, Gives]:
        return {
            p["id"]: Gives(p["videos"], p["tries"], p["discount"], p["coupon"])
            for p in self.config["prizes"]
        }

    @property
    def chances(self) -> dict[int, float]:
        """Of each prize of the settings, in that very draw."""
        found = {key: max(self.weights.get(str(key), 0), 0) for key in self.gives}
        whole = sum(found.values())
        if whole:
            return {key: weight / whole for key, weight in found.items()}
        # nothing could come out: the first empty prize does (roll.pick_prize)
        empty = next(
            (k for k, g in self.gives.items() if g == Gives() and str(k) in self.weights), 0
        )
        return {key: float(key == empty) for key in found}

    @property
    def planned(self) -> dict[int, float]:
        """The chances of a bought play as the owner set them."""
        weights = {p["id"]: max(p["paid_weight"], 0) for p in self.config["prizes"]}
        whole = sum(weights.values())
        return {key: weight / whole if whole else 0.0 for key, weight in weights.items()}

    def mean(self, chances: dict[int, float]) -> Mean:
        gives = [self.gives[key] for key in chances]
        stars = [g.videos * self.config["key_stars"] for g in gives]
        return mean_of(list(chances.values()), stars, [g.tries for g in gives])

    def batch(self, chances: dict[int, float]) -> Batch:
        worth = sum(g.videos for g in self.groups) * self.config["key_stars"]
        price = max(int(self.config["settings"][PRICE]), 1)
        tries = sum(g.tries for g in self.groups)
        return Batch(self.plays, worth, tries, price, self.mean(chances))


def _odds(groups: Iterable[Group], configs: dict[int, dict[str, Any]]) -> list[Odds]:
    found: dict[tuple[Any, ...], Odds] = {}
    for g in groups:
        key = (g.config_id, g.source, *sorted(g.weights.items()))
        if key not in found:
            found[key] = Odds(configs[g.config_id], g.source, g.weights, [])
        found[key].groups.append(g)
    return list(found.values())


def _back(bought: Sequence[Odds]) -> Back | None:
    batches = [odds.batch(odds.chances) for odds in bought]
    fact, due = per_spin(batches)
    _, plan = per_spin([odds.batch(odds.planned) for odds in bought])
    if fact is None or due is None or plan is None:
        return None
    return Back(fact.rate, plan.rate, due.rate, stray(batches, due))


def _prizes(drawn: Iterable[Odds]) -> dict[Gives, Due]:
    came: dict[Gives, int] = defaultdict(int)
    due: dict[Gives, float] = defaultdict(float)
    variance: dict[Gives, float] = defaultdict(float)
    for odds in drawn:
        gives = odds.gives
        chances: dict[Gives, float] = defaultdict(float)
        for key, chance in odds.chances.items():
            chances[gives[key]] += chance
        for what, chance in chances.items():
            due[what] += chance * odds.plays
            variance[what] += chance * (1 - chance) * odds.plays
        for g in odds.groups:
            if g.prize_id in gives:
                came[gives[g.prize_id]] += g.plays
    listed = {what for what in due if due[what] or came[what]}
    return {what: Due(came[what], due[what], variance[what]) for what in sorted(listed)}


def _side(groups: Sequence[Group]) -> Side:
    plays = sum(g.plays for g in groups)
    wins = plays - sum(g.empty for g in groups)
    return Side(plays, wins, sum(g.videos for g in groups), sum(g.tries for g in groups))


def figures_of(groups: Sequence[Group], configs: dict[int, dict[str, Any]]) -> Figures:
    drawn = _odds(groups, configs)
    by = {source: [odds for odds in drawn if odds.source == source] for source in SOURCES}
    return Figures(
        sides={s: _side([g for g in groups if g.source == s]) for s in SOURCES if by[s]},
        back=_back(by[BOUGHT]),
        prizes={ALL: _prizes(drawn), **{s: _prizes(found) for s, found in by.items() if found}},
        unpaid=sum(odds.plays for odds in drawn if len(odds.weights) < len(odds.gives)),
    )


async def figures(uow: Uow, game_id: int, span: Span, config_id: int | None = None) -> Figures:
    """The plays of the game in the span; `config_id`: only those by these settings."""
    groups = await uow.play_draws.stats.groups(game_id, span, config_id)
    return figures_of(groups, await uow.play_draws.stats.configs({g.config_id for g in groups}))


@dataclass(frozen=True)
class People:
    players: dict[str, int]  # by the kind of try, all of them under ALL
    dry: tuple[int, int, int]  # the longest run, players with a long one, those who stopped on it
    next_day: Returned
    week: Returned


async def people(uow: Uow, game_id: int, span: Span, now: datetime) -> People:
    """Who came back is told of those whose first play of the game was within COHORT and after the
    record began, whatever the span. `now`: naive UTC."""
    stats, began = uow.play_draws.stats, await uow.play_draws.stats.first_at()
    since = max(now - COHORT, began or now)
    return People(
        players=await stats.players(game_id, span),
        dry=await stats.dry(game_id, span, DRY, now - GONE),
        next_day=Returned(*await stats.returned(game_id, now, since, (1, 2), span.without)),
        week=Returned(*await stats.returned(game_id, now, since, (1, 7), span.without)),
    )
