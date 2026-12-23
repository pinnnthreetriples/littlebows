"""«Хотя бы зашли» of «📈 Воронка»: the return days of those who at least came, known only since
the recording began: whoever had a return day before it is left out, not counted as not back."""

from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

from shop_bot.handlers.admin.stats_funnel import funnel_text
from shop_bot.services.funnel import Cohort, Joined, Play, Seen, funnel

MOSCOW = ZoneInfo("Europe/Moscow")
TODAY = date(2026, 12, 20)
RELEASE = date(2026, 12, 10)


def at(day: date, hour: int = 10) -> datetime:
    local = datetime(day.year, day.month, day.day, hour, tzinfo=MOSCOW)
    return local.astimezone(UTC).replace(tzinfo=None)


def cohort(joined: tuple[date, ...], *seen: Seen, plays: tuple[Play, ...] = ()) -> Cohort:
    people = tuple(Joined(n, at(day), False) for n, day in enumerate(joined, start=1))
    return Cohort(people, plays, seen=seen, seen_since=at(RELEASE, 15))


def counts(found: Cohort, *keys: str) -> list[tuple[int, int]]:
    steps = funnel(found, MOSCOW, TODAY).steps
    return [(steps[key].count, steps[key].base) for key in keys]


def test_looking_around_is_coming_but_not_the_old_return() -> None:
    day = RELEASE + timedelta(days=1)
    found = cohort((day, day), Seen(1, at(day)), Seen(1, at(day + timedelta(days=1))))
    assert counts(found, "day1", "seen1") == [(0, 2), (1, 2)]


def test_the_next_day_starts_at_midnight_in_moscow() -> None:
    day = RELEASE + timedelta(days=1)
    midnight = at(day + timedelta(days=1), 0)
    assert counts(cohort((day,), Seen(1, midnight - timedelta(seconds=1))), "seen1") == [(0, 1)]
    assert counts(cohort((day,), Seen(1, midnight)), "seen1") == [(1, 1)]


def test_whose_return_day_was_not_recorded_whole_is_unknown_and_not_absent() -> None:
    eve = RELEASE - timedelta(days=1)  # the next day is the release: only its evening is known
    found = cohort((RELEASE - timedelta(days=5), eve, RELEASE), Seen(3, at(eve)))
    assert counts(found, "day1", "seen1") == [(0, 3), (0, 1)]
    assert counts(found, "week", "seen7") == [(0, 3), (0, 1)]


def test_a_week_is_any_of_its_six_days() -> None:
    found = cohort((RELEASE, RELEASE), Seen(1, at(RELEASE + timedelta(days=6))))
    late = cohort((RELEASE,), Seen(1, at(RELEASE + timedelta(days=7))))
    assert counts(found, "seen7") == [(1, 2)] and counts(late, "seen7") == [(0, 1)]


def test_the_text_says_since_when_only_while_someone_is_left_out() -> None:
    note = "👣 👟 считаются с 10.12.2026, раньше данных нет"
    old = funnel(cohort((RELEASE - timedelta(days=1), RELEASE)), MOSCOW, TODAY)
    text = funnel_text("all", old, None)
    assert note in text and "👣 Хотя бы зашли на след. день 0 из 1 (0%)" in text
    new = funnel(cohort((RELEASE,)), MOSCOW, TODAY)
    assert note not in funnel_text("all", new, None)
