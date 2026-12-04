"""«📈 Воронка» of the statistics, counted: the new Telegram users of a period (a cohort) and
what each of them did from joining until now. Every step is the number of distinct people of
the cohort who did it; the steps are not a strict funnel (a buyer counts even if he never
played). Pure: the rows come from repos/funnel.py, the shop's time zone and today's date from
the caller.

The return days are shop-local calendar dates: a person's day 0 is the date he joined, he is
«active» on a date when he played or a paid invoice of his came in that date. A return day is
known only once it has ended, so the people whose day has not ended yet are left out of it."""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

from shop_bot.db.models.invoices import CRYPTO_METHODS

MONEY_METHODS = ("stars", *CRYPTO_METHODS)
KINDS = ("video", "full_access", "game_tries", "premium")
# The stable keys of the steps, in the order of the screen: a list of the people behind a step
# is opened by its key.
PLAY_STEPS = {"free": "free", "bonus": "bonus", "bought": "bought"}  # key: GamePlay.source
STEPS = ("free", "bonus", "bought", "bill", "paid", "day1", "week", "block")
WEEK = 6  # the days after day 0 that make up the first week


@dataclass(frozen=True)
class Joined:
    """A person of the cohort: when he pressed /start (naive UTC) and whether the bot could not
    write to him the last time it tried."""

    user_id: int
    at: datetime
    blocked: bool


@dataclass(frozen=True)
class Play:
    user_id: int
    at: datetime
    source: str  # "free", "bonus" or "bought"


@dataclass(frozen=True)
class Bill:
    """An invoice of the cohort: `kept` — paid and not refunded, `at` — when its money came in
    (when it was made, if it was never paid)."""

    user_id: int
    kind: str
    method: str
    kept: bool
    at: datetime


@dataclass(frozen=True)
class Cohort:
    people: tuple[Joined, ...] = ()
    plays: tuple[Play, ...] = ()
    bills: tuple[Bill, ...] = ()


@dataclass(frozen=True)
class Step:
    """`count` people of the `base` the step is measured on: the whole cohort, or for a return
    day only the people whose day has ended."""

    key: str
    count: int
    base: int

    @property
    def percent(self) -> int | None:
        """The share in whole percent, rounded half up; None when there is nobody to count."""
        if not self.base:
            return None
        return (200 * self.count + self.base) // (2 * self.base)


@dataclass(frozen=True)
class Funnel:
    came: int
    steps: dict[str, Step]
    paid_kinds: dict[str, int]  # distinct payers per kind of goods, the kinds nobody paid left out


def delta(now: Step, before: Step | None) -> int | None:
    """The change of a step's share in percentage points (of the shares as shown, rounded);
    None when a side has no share."""
    if before is None or now.percent is None or before.percent is None:
        return None
    return now.percent - before.percent


def local_day(moment: datetime, tz: ZoneInfo) -> date:
    return moment.replace(tzinfo=UTC).astimezone(tz).date()


def _paid(bill: Bill) -> bool:
    return bill.kept and bill.method in MONEY_METHODS


def _who(items: Iterable[Play | Bill]) -> set[int]:
    return {item.user_id for item in items}


def _active_days(cohort: Cohort, tz: ZoneInfo) -> dict[int, set[date]]:
    """The local dates each person played or had a paid invoice come in."""
    found: dict[int, set[date]] = {}
    moments = [*cohort.plays, *(bill for bill in cohort.bills if bill.kept)]
    for item in moments:
        found.setdefault(item.user_id, set()).add(local_day(item.at, tz))
    return found


def _returned(cohort: Cohort, tz: ZoneInfo, today: date, last: int, key: str) -> Step:
    """The people active on any of days 1..`last`, of those whose day `last` has ended."""
    active = _active_days(cohort, tz)
    count = base = 0
    for person in cohort.people:
        start = local_day(person.at, tz)
        if start + timedelta(days=last) >= today:
            continue
        base += 1
        days = active.get(person.user_id, set())
        count += any(start + timedelta(days=n) in days for n in range(1, last + 1))
    return Step(key, count, base)


def funnel(cohort: Cohort, tz: ZoneInfo, today: date) -> Funnel:
    """The numbers of the screen; `today` is the shop's local date now."""
    came = len(cohort.people)
    paid = [bill for bill in cohort.bills if _paid(bill)]
    sets = {
        key: _who(play for play in cohort.plays if play.source == source)
        for key, source in PLAY_STEPS.items()
    }
    sets["bill"] = _who(bill for bill in cohort.bills if bill.method != "promo")
    sets["paid"] = _who(paid)
    sets["block"] = {person.user_id for person in cohort.people if person.blocked}
    steps = {key: Step(key, len(found), came) for key, found in sets.items()}
    steps["day1"] = _returned(cohort, tz, today, 1, "day1")
    steps["week"] = _returned(cohort, tz, today, WEEK, "week")
    kinds = {kind: len(_who(bill for bill in paid if bill.kind == kind)) for kind in KINDS}
    ordered = {key: steps[key] for key in STEPS}
    return Funnel(came, ordered, {kind: n for kind, n in kinds.items() if n})
