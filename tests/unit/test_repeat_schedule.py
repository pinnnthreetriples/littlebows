"""The maths of repeating broadcasts: both schedule modes, weekdays, languages, time zone."""

from datetime import date, datetime
from zoneinfo import ZoneInfo

import pytest

from shop_bot.db.models.repeat import RepeatBroadcast
from shop_bot.services.errors import Notice
from shop_bot.services.repeat import describe, schedule

MOSCOW = ZoneInfo("Europe/Moscow")  # UTC+3 all year
BERLIN = ZoneInfo("Europe/Berlin")  # UTC+1 in winter, UTC+2 in summer
EVERY_DAY = list(range(7))
# 2026-11-09 is a Monday.
MONDAY_NOON_UTC = datetime(2026, 11, 9, 12, 0)


def _daily(weekdays: list[int], at: str = "12:00", **fields: object) -> RepeatBroadcast:
    fields = {"lang_times": {}} | fields
    return RepeatBroadcast(title="t", mode="daily", weekdays=weekdays, at_time=at, **fields)


def _interval(minutes: int) -> RepeatBroadcast:
    return RepeatBroadcast(title="t", mode="interval", interval_minutes=minutes, lang_times={})


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("12:00", "12:00"),
        ("9:30", "09:30"),
        ("09.05", "09:05"),
        ("7", "07:00"),
        (" 23:59 ", "23:59"),
    ],
)
def test_time_is_read_in_a_few_ways(raw: str, expected: str) -> None:
    assert schedule.parse_time(raw) == expected


@pytest.mark.parametrize("raw", ["", "25:00", "12:60", "полдень", "12:5", "-1"])
def test_wrong_time_is_refused_with_an_example(raw: str) -> None:
    with pytest.raises(Notice, match="12:00"):
        schedule.parse_time(raw)


def test_until_date_formats_and_limits() -> None:
    today = date(2026, 11, 9)
    assert schedule.parse_until("31.12.2026", today) == date(2026, 12, 31)
    assert schedule.parse_until("31.12.26", today) == date(2026, 12, 31)
    assert schedule.parse_until("9.11", today) == today  # the day itself still counts
    assert schedule.parse_until("5.3", today) == date(2027, 3, 5)  # passed this year: the next
    assert schedule.parse_until("-", today) is None
    for bad in ("31.02.2027", "вчера", "1.1.2020"):
        with pytest.raises(Notice):
            schedule.parse_until(bad, today)


def test_interval_counts_from_the_anchor_and_skips_downtime() -> None:
    anchor = datetime(2026, 11, 9, 10, 0)
    hour = 60
    assert schedule.next_interval(anchor, hour, datetime(2026, 11, 9, 10, 0, 5)) == datetime(
        2026, 11, 9, 11, 0
    )
    # The tick came late: the cadence stays on the hour.
    assert schedule.next_interval(anchor, hour, datetime(2026, 11, 9, 11, 30)) == datetime(
        2026, 11, 9, 12, 0
    )
    # Five days of downtime: one next send, not a backlog.
    assert schedule.next_interval(anchor, hour, datetime(2026, 11, 14, 10, 20)) == datetime(
        2026, 11, 14, 11, 0
    )
    assert schedule.next_interval(anchor, hour, datetime(2026, 11, 9, 9, 0)) == anchor


def test_daily_uses_the_shop_time_zone() -> None:
    # 12:00 in Moscow is 09:00 UTC.
    got = schedule.next_daily(datetime(2026, 11, 9, 5, 0), EVERY_DAY, "12:00", MOSCOW)
    assert got == datetime(2026, 11, 9, 9, 0)
    # Already past today's time: tomorrow.
    got = schedule.next_daily(datetime(2026, 11, 9, 9, 0), EVERY_DAY, "12:00", MOSCOW)
    assert got == datetime(2026, 11, 10, 9, 0)
    # 00:30 Moscow on the 10th is still the 9th in UTC.
    got = schedule.next_daily(datetime(2026, 11, 9, 20, 0), EVERY_DAY, "00:30", MOSCOW)
    assert got == datetime(2026, 11, 9, 21, 30)


def test_daily_time_zone_follows_daylight_saving_time() -> None:
    winter = schedule.next_daily(datetime(2026, 1, 12, 0, 0), EVERY_DAY, "12:00", BERLIN)
    summer = schedule.next_daily(datetime(2026, 7, 13, 0, 0), EVERY_DAY, "12:00", BERLIN)
    assert (winter.hour, summer.hour) == (11, 10)


def test_daily_picks_only_the_chosen_weekdays() -> None:
    monday, friday, sunday = 0, 4, 6
    weekdays = [monday, friday]
    after = datetime(2026, 11, 9, 9, 0)  # Monday, right at the send time
    first = schedule.next_daily(after, weekdays, "12:00", MOSCOW)
    assert first == datetime(2026, 11, 13, 9, 0)  # Friday
    assert schedule.next_daily(first, weekdays, "12:00", MOSCOW) == datetime(2026, 11, 16, 9, 0)
    assert schedule.next_daily(after, [sunday], "12:00", MOSCOW) == datetime(2026, 11, 15, 9, 0)
    with pytest.raises(Notice):
        schedule.next_daily(after, [], "12:00", MOSCOW)


def test_a_language_with_its_own_time_forms_its_own_group() -> None:
    broadcast = _daily(EVERY_DAY, lang_times={"de": "10:00"})
    assert schedule.group_of(broadcast, "de") == "de"
    assert schedule.group_of(broadcast, "en") == ""
    assert schedule.group_of(broadcast, None) == ""
    assert schedule.wanted_langs(broadcast) == ["", "de"]
    assert schedule.time_for(broadcast, "de") == "10:00"
    assert schedule.time_for(broadcast, "en") == "12:00"
    broadcast.lang_times = {"ru": "08:00"}  # people who chose nothing read Russian
    assert schedule.group_of(broadcast, None) == "ru"
    broadcast.mode = "interval"
    assert schedule.group_of(broadcast, "ru") == "" and schedule.wanted_langs(broadcast) == [""]


def test_first_run_and_following_in_both_modes() -> None:
    now = datetime(2026, 11, 9, 5, 0)
    every_3h = _interval(180)
    assert schedule.first_run(every_3h, "", now, MOSCOW, immediate=True) == now
    assert schedule.first_run(every_3h, "", now, MOSCOW, immediate=False) == datetime(
        2026, 11, 9, 8, 0
    )
    assert schedule.following(every_3h, "", now, datetime(2026, 11, 9, 5, 1), MOSCOW) == datetime(
        2026, 11, 9, 8, 0
    )
    own = _daily(EVERY_DAY, lang_times={"de": "10:00"})
    assert schedule.first_run(own, "", now, MOSCOW, True) == datetime(2026, 11, 9, 9, 0)
    assert schedule.first_run(own, "de", now, MOSCOW, True) == datetime(2026, 11, 9, 7, 0)
    assert schedule.following(
        own, "de", datetime(2026, 11, 9, 7, 0), datetime(2026, 11, 9, 7, 1), MOSCOW
    ) == datetime(2026, 11, 10, 7, 0)


def test_the_last_day_counts_and_the_next_one_ends_it() -> None:
    broadcast = _daily(EVERY_DAY, until_date=date(2026, 11, 9))
    assert not schedule.finished(broadcast, datetime(2026, 11, 9, 20, 59), MOSCOW)  # 23:59 there
    assert schedule.finished(broadcast, datetime(2026, 11, 9, 21, 0), MOSCOW)  # 00:00 the 10th
    assert not schedule.finished(_daily(EVERY_DAY), datetime(2030, 1, 1), MOSCOW)


def test_an_interval_under_ten_minutes_is_a_spam_warning_not_a_ban() -> None:
    assert schedule.spammy(_interval(9)) and not schedule.spammy(_interval(10))
    assert not schedule.spammy(_daily(EVERY_DAY))
    assert describe.warning(_interval(1))[0].startswith("⚠️")
    assert describe.warning(_interval(30)) == []


def test_schedule_in_plain_words() -> None:
    assert describe.when_short(_interval(180)) == "каждые 3 ч"
    assert describe.when_short(_interval(90)) == "каждые 1 ч 30 мин"
    assert describe.when_short(_daily(EVERY_DAY)) == "каждый день в 12:00"
    assert describe.when_short(_daily([0, 1, 2, 3, 4], "09:30")) == "по будням в 09:30"
    assert describe.when_short(_daily([5, 6])) == "по выходным в 12:00"
    assert describe.when_short(_daily([0, 2])) == "пн, ср в 12:00"
    assert describe.summary(_interval(180)) == "Каждые 3 ч, всем, первая — сразу."
    assert describe.summary(_daily(EVERY_DAY)) == "Каждый день в 12:00, всем."
    own = _daily(EVERY_DAY, lang_times={"de": "10:00"})
    assert "🇩🇪 в 10:00" in describe.summary(own)
    assert "Europe/Moscow" in describe.sentence(own, MOSCOW)
