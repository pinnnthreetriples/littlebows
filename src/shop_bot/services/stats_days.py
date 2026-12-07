"""Moments told apart by shop day, for the bars of the statistics cards: how many fell on each
day, what they added up to, how many different people. A moment is naive UTC, as the database
keeps it; one outside the days is left out."""

from collections import Counter, defaultdict
from collections.abc import Iterable
from datetime import date, datetime
from zoneinfo import ZoneInfo

from shop_bot.services.funnel import local_day


def count_by_day(
    moments: Iterable[datetime], days: tuple[date, ...], tz: ZoneInfo
) -> tuple[int, ...]:
    found = Counter(local_day(moment, tz) for moment in moments)
    return tuple(found[day] for day in days)


def sum_by_day(
    rows: Iterable[tuple[datetime, int]], days: tuple[date, ...], tz: ZoneInfo
) -> tuple[int, ...]:
    found: Counter[date] = Counter()
    for moment, amount in rows:
        found[local_day(moment, tz)] += amount
    return tuple(found[day] for day in days)


def people_by_day(
    rows: Iterable[tuple[int, datetime]], days: tuple[date, ...], tz: ZoneInfo
) -> tuple[int, ...]:
    """Different people a day: one who did several things that day counts once."""
    found: defaultdict[date, set[int]] = defaultdict(set)
    for user_id, moment in rows:
        found[local_day(moment, tz)].add(user_id)
    return tuple(len(found[day]) for day in days)
