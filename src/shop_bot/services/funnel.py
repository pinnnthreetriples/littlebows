"""«📈 Воронка» of the statistics, counted: the new Telegram users of a period (a cohort) and
what each of them did from joining until now. Every step is the number of distinct people of
the cohort who did it; the steps are not a strict funnel (a buyer counts even if he never
played). Pure: the rows come from repos/funnel.py, the shop's time zone and today's date from
the caller.

The return days are shop-local calendar dates: a person's day 0 is the date he joined, he is
«active» on a date when he played or a paid invoice of his came in that date. A return day is
known only once it has ended, so the people whose day has not ended yet are left out of it.

The days a person at least came (`seen1`, `seen7`: the same return days, but looking around is
enough) are recorded since `Cohort.seen_since` only (services/day_visits.py): whoever had a return
day before it or on it is left out too, as nobody knows whether he came."""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

from shop_bot.db.models.invoices import CRYPTO_METHODS

MONEY_METHODS = ("stars", *CRYPTO_METHODS)
KINDS = ("video", "full_access", "game_tries", "premium", "game_stars")
# The stable keys of the steps, in the order of the screen: a list of the people behind a step
# is opened by its key.
PLAY_STEPS = {"free": "free", "bonus": "bonus", "bought": "bought"}  # key: GamePlay.source
DOING = ("free", "bonus", "bought", "bill", "paid", "day1", "seen1", "week", "seen7", "block")
# «Куда зашли»: the sections a person first opened, and «nowhere» for none of them.
SECTIONS = ("videos", "games", "full_access")
VISITS = (*SECTIONS, "nowhere")
STEPS = (*DOING, *VISITS)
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
class Visit:
    """The first visit of a person to a section: one of `SECTIONS`."""

    user_id: int
    section: str


@dataclass(frozen=True)
class Seen:
    """The person came to the bot, the game or the site: the first moment of a day there."""

    user_id: int
    at: datetime


@dataclass(frozen=True)
class Cohort:
    """`seen_since`: when `seen` began to be recorded (naive UTC), None when it always was."""

    people: tuple[Joined, ...] = ()
    plays: tuple[Play, ...] = ()
    bills: tuple[Bill, ...] = ()
    visits: tuple[Visit, ...] = ()
    seen: tuple[Seen, ...] = ()
    seen_since: datetime | None = None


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
class Doers:
    """The people of a step: `did` it, of the `base` it is measured on (`did` is in `base`)."""

    did: frozenset[int]
    base: frozenset[int]


@dataclass(frozen=True)
class Funnel:
    """`seen_from`: the shop date `seen1` and `seen7` are known since, when some of the cohort
    joined before it and are left out of them; None when everyone is known."""

    came: int
    steps: dict[str, Step]
    paid_kinds: dict[str, int]  # distinct payers per kind of goods, the kinds nobody paid left out
    seen_from: date | None = None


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


def _who(items: Iterable[Play | Bill | Visit]) -> frozenset[int]:
    return frozenset(item.user_id for item in items)


Days = dict[int, set[date]]


def _days(items: Iterable[Play | Bill | Seen], tz: ZoneInfo) -> Days:
    """The local dates each person has something on."""
    found: Days = {}
    for item in items:
        found.setdefault(item.user_id, set()).add(local_day(item.at, tz))
    return found


def _returned(
    cohort: Cohort, active: Days, tz: ZoneInfo, today: date, last: int, after: date | None = None
) -> Doers:
    """The people with something in `active` on any of days 1..`last`, of those whose day `last`
    has ended and, with `after`, whose day 1 is later than it."""
    did: set[int] = set()
    base: set[int] = set()
    for person in cohort.people:
        start = local_day(person.at, tz)
        if start + timedelta(days=last) >= today:
            continue
        if after is not None and start + timedelta(days=1) <= after:
            continue
        base.add(person.user_id)
        days = active.get(person.user_id, set())
        if any(start + timedelta(days=n) in days for n in range(1, last + 1)):
            did.add(person.user_id)
    return Doers(frozenset(did), frozenset(base))


def step_people(cohort: Cohort, tz: ZoneInfo, today: date) -> dict[str, Doers]:
    """Per step key, in the order of `STEPS`: who of the cohort did it and of whom it is
    measured. Both the counts of the screen and the lists behind them come from here."""
    everyone = frozenset(person.user_id for person in cohort.people)
    did = {
        key: _who(play for play in cohort.plays if play.source == source)
        for key, source in PLAY_STEPS.items()
    }
    did["bill"] = _who(bill for bill in cohort.bills if bill.method != "promo")
    did["paid"] = _who(bill for bill in cohort.bills if _paid(bill))
    did["block"] = frozenset(person.user_id for person in cohort.people if person.blocked)
    for section in SECTIONS:
        did[section] = _who(visit for visit in cohort.visits if visit.section == section)
    did["nowhere"] = everyone - _who(v for v in cohort.visits if v.section in SECTIONS)
    found = {key: Doers(people & everyone, everyone) for key, people in did.items()}
    active = _days([*cohort.plays, *(bill for bill in cohort.bills if bill.kept)], tz)
    seen, since = _days(cohort.seen, tz), cohort.seen_since
    after = local_day(since, tz) if since is not None else None
    for played, came, last in (("day1", "seen1", 1), ("week", "seen7", WEEK)):
        found[played] = _returned(cohort, active, tz, today, last)
        found[came] = _returned(cohort, seen, tz, today, last, after)
    return {key: found[key] for key in STEPS}


def funnel(cohort: Cohort, tz: ZoneInfo, today: date) -> Funnel:
    """The numbers of the screen; `today` is the shop's local date now."""
    steps = {
        key: Step(key, len(doers.did), len(doers.base))
        for key, doers in step_people(cohort, tz, today).items()
    }
    paid = [bill for bill in cohort.bills if _paid(bill)]
    kinds = {kind: len(_who(bill for bill in paid if bill.kind == kind)) for kind in KINDS}
    since = local_day(cohort.seen_since, tz) if cohort.seen_since is not None else None
    if since is not None and all(local_day(person.at, tz) >= since for person in cohort.people):
        since = None
    return Funnel(len(cohort.people), steps, {kind: n for kind, n in kinds.items() if n}, since)
