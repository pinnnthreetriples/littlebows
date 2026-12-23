"""The periods of «📊 Статистика» as spans of time: whole calendar days of shop time, also on the
days the clocks change."""

from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import column

from shop_bot.handlers.admin.stats import PERIODS, span_of
from shop_bot.repos.span import ALL_TIME, Span

MOSCOW, BERLIN = ZoneInfo("Europe/Moscow"), ZoneInfo("Europe/Berlin")


def utc(year: int, month: int, day: int, hour: int = 0) -> datetime:
    """A moment as the database keeps it: naive UTC."""
    return datetime(year, month, day, hour)


def test_moscow_late_in_the_evening() -> None:
    now = datetime(2026, 12, 4, 20, 30, tzinfo=UTC)  # 23:30 on the 4th in Moscow
    assert span_of("today", now, MOSCOW) == Span(utc(2026, 12, 3, 21), None)
    assert span_of("yday", now, MOSCOW) == Span(utc(2026, 12, 2, 21), utc(2026, 12, 3, 21))
    assert span_of("d7", now, MOSCOW) == Span(utc(2026, 11, 27, 21), None)  # from the 28th
    assert span_of("d30", now, MOSCOW) == Span(utc(2026, 11, 4, 21), None)  # from the 5th
    assert span_of("all", now, MOSCOW) == ALL_TIME


def test_just_after_midnight_is_already_the_next_day() -> None:
    now = datetime(2026, 12, 4, 21, 30, tzinfo=UTC)  # 00:30 on the 5th in Moscow
    assert span_of("today", now, MOSCOW).since == utc(2026, 12, 4, 21)
    assert span_of("yday", now, MOSCOW) == Span(utc(2026, 12, 3, 21), utc(2026, 12, 4, 21))


@pytest.mark.parametrize(
    ("now", "hours"),
    [
        (datetime(2026, 3, 30, 10, tzinfo=UTC), 23),  # Sunday the 29th lost an hour
        (datetime(2026, 10, 26, 10, tzinfo=UTC), 25),  # Sunday the 25th got one more
    ],
)
def test_a_day_of_a_clock_change_is_still_one_calendar_day(now: datetime, hours: int) -> None:
    today, yday = span_of("today", now, BERLIN), span_of("yday", now, BERLIN)
    assert today.since is not None and yday.since is not None and yday.until is not None
    assert yday.until == today.since  # no gap and no overlap
    assert yday.until - yday.since == timedelta(hours=hours)
    for moment in (yday.since, yday.until):  # both ends are 00:00 in Berlin
        local = moment.replace(tzinfo=UTC).astimezone(BERLIN)
        assert (local.hour, local.minute) == (0, 0)
    week = span_of("d7", now, BERLIN).since
    assert week is not None
    assert week.replace(tzinfo=UTC).astimezone(BERLIN).date() == now.date() - timedelta(days=6)


@pytest.mark.parametrize("tz", [MOSCOW, BERLIN, ZoneInfo("America/New_York")])
def test_the_periods_nest_and_only_yesterday_has_an_end(tz: ZoneInfo) -> None:
    now = datetime(2026, 11, 1, 6, 15, tzinfo=UTC)
    spans = {key: span_of(key, now, tz) for key in PERIODS}
    assert [key for key, span in spans.items() if span.until is not None] == ["yday"]
    starts = [spans[key].since for key in ("today", "yday", "d7", "d30")]
    assert None not in starts
    assert sorted((start for start in starts if start is not None), reverse=True) == starts
    assert spans["all"] == ALL_TIME and span_of("??", now, tz) == ALL_TIME


def test_the_bounds_are_half_open_and_none_is_no_bound() -> None:
    at = column("at")
    who = column("who")
    assert ALL_TIME.bounds(at, who) == []
    found = Span(utc(2026, 1, 1), utc(2026, 1, 2)).bounds(at, who)
    assert [str(cond) for cond in found] == ["at >= :at_1", "at < :at_1"]
    [cond] = Span(without=frozenset({7, 5})).bounds(at, who)  # whose rows are left out
    assert str(cond.compile(compile_kwargs={"literal_binds": True})) == "(who NOT IN (5, 7))"
