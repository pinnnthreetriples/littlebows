"""The arithmetic every report of a game shares («Барабаны»: reels/report.py, the wheel and «Сапёр»:
play_report.py, the secret room: room_report.py): what the plays really gave next to what the settings
they were made by promised, and how much of the difference chance alone explains. Pure.

What one bought try gives back is worked out from the play alone and not from the money: a try won
may be spent in another game and the other way round. A won try is played out by the same average."""

from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import timedelta
from math import sqrt
from statistics import NormalDist

DRY = 5  # so many plays with no win in a row are a long run
GONE = timedelta(days=1)  # a player with no play for so long has stopped
COHORT = timedelta(days=30)  # who came back is told of those who began within it
SURE = 1.96  # standard deviations: 95 of 100 fall within
FEW = 5  # a prize that should have come fewer times is too early to judge


@dataclass(frozen=True)
class PerSpin:
    """What one bought play gives on average."""

    worth: float  # in stars, a video at what a key of the secret room gave on average then
    tries: float  # won
    price: float  # of a try then, in stars

    @property
    def rate(self) -> float | None:
        """The share of the price that comes back, the won tries played out; None: they never end."""
        return self.worth / (1 - self.tries) / self.price if self.tries < 1 else None


@dataclass(frozen=True)
class Mean:
    """What a play by some odds gives on average: stars and won tries, and the variance of it."""

    worth: float
    tries: float
    spread: float


@dataclass(frozen=True)
class Batch:
    """The bought plays drawn by the same odds at the same price: how many, what they won in all
    (`worth` in stars and `tries`), and what one of them gives on average."""

    plays: int
    worth: float
    tries: int
    price: float
    mean: Mean


def spread(chances: Iterable[float], given: Iterable[float], mean: float) -> float:
    """The variance of a draw that gives `given` with these `chances`, `mean` on average."""
    return sum(c * v * v for c, v in zip(chances, given, strict=True)) - mean * mean


def mean_of(chances: Sequence[float], stars: Sequence[float], tries: Sequence[int]) -> Mean:
    """The average of a draw of prizes worth `stars` or giving `tries`. A won try is worth what a
    play gives on average; when they never end nothing can be told of the spread."""
    worth = sum(c * s for c, s in zip(chances, stars, strict=True))
    won = sum(c * n for c, n in zip(chances, tries, strict=True))
    if won >= 1:
        return Mean(worth, won, 0.0)
    whole = worth / (1 - won)
    given = [s + n * whole for s, n in zip(stars, tries, strict=True)]
    return Mean(worth, won, spread(chances, given, whole))


def per_spin(batches: Sequence[Batch]) -> tuple[PerSpin | None, PerSpin | None]:
    """(the fact, the plan) of a bought play; the odds of each batch count by its plays."""
    plays = sum(b.plays for b in batches)
    if not plays:
        return None, None
    price = sum(b.price * b.plays for b in batches) / plays
    fact = PerSpin(
        sum(b.worth for b in batches) / plays, sum(b.tries for b in batches) / plays, price
    )
    worth = tries = 0.0
    for b in batches:
        worth += b.mean.worth * b.plays
        tries += b.mean.tries * b.plays
    return fact, PerSpin(worth / plays, tries / plays, price)


def stray(batches: Sequence[Batch], plan: PerSpin | None) -> float | None:
    """How far from the plan chance alone may take the rate of these plays, 95 times of 100."""
    if plan is None or plan.tries >= 1:
        return None
    total = sum(b.mean.spread * b.plays for b in batches)
    return sure(total) / sum(b.plays for b in batches) / (1 - plan.tries) / plan.price


def sure(variance: float) -> float:
    """How far chance alone may take a sum of this `variance`, 95 times of 100."""
    return SURE * sqrt(max(variance, 0))


@dataclass(frozen=True)
class Due:
    """How often something came out and how often it should have: `variance` is that of chance."""

    came: int
    due: float
    variance: float

    @property
    def early(self) -> bool:
        return self.due < FEW

    def reach(self, compared: int) -> float:
        """How far chance may take the count when `compared` of them are looked at together: of
        many prizes one is always the luckiest, so each is allowed more (95 of 100 for all at
        once). Half a time more, as a count is whole."""
        z = NormalDist().inv_cdf(1 - 0.05 / (2 * max(compared, 1)))
        return z * sqrt(max(self.variance, 0)) + 0.5

    def odd(self, compared: int) -> int:
        """1: came out more often than chance explains, −1: less often, 0: within it or too early."""
        apart = self.came - self.due
        if self.early or abs(apart) <= self.reach(compared):
            return 0
        return 1 if apart > 0 else -1


@dataclass(frozen=True)
class Returned:
    """`came` of the `players` whose first play was long enough ago to tell."""

    players: int
    came: int
