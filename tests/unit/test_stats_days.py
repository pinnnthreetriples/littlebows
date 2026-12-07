"""Moments told apart by shop day: a moment near midnight lands on the shop's day, not UTC's;
moments outside the days are left out; a person counts once a day."""

from datetime import date, datetime
from zoneinfo import ZoneInfo

from shop_bot.services.stats_days import count_by_day, people_by_day, sum_by_day

TZ = ZoneInfo("Europe/Moscow")  # UTC+3
DAYS = (date(2026, 12, 5), date(2026, 12, 6))


def test_a_moment_falls_on_the_shop_day() -> None:
    moments = [
        datetime(2026, 12, 4, 20, 59),  # 23:59 on the 4th: before the days
        datetime(2026, 12, 4, 21, 0),  # 00:00 on the 5th
        datetime(2026, 12, 5, 20, 59),  # 23:59 on the 5th
        datetime(2026, 12, 5, 21, 0),  # 00:00 on the 6th
        datetime(2026, 12, 6, 21, 0),  # the 7th: after the days
    ]
    assert count_by_day(moments, DAYS, TZ) == (2, 1)


def test_amounts_add_up_by_day() -> None:
    rows = [(datetime(2026, 12, 5, 10), 40), (datetime(2026, 12, 5, 11), 25)]
    assert sum_by_day(rows, DAYS, TZ) == (65, 0)


def test_a_person_counts_once_a_day() -> None:
    rows = [
        (7, datetime(2026, 12, 5, 10)),
        (7, datetime(2026, 12, 5, 12)),
        (8, datetime(2026, 12, 5, 12)),
        (7, datetime(2026, 12, 6, 12)),
    ]
    assert people_by_day(rows, DAYS, TZ) == (2, 1)


def test_no_days_no_bars() -> None:
    assert count_by_day([datetime(2026, 12, 5)], (), TZ) == ()
