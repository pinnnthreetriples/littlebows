"""«📈 Воронка», counted: each step is distinct people of the cohort, a share of those who came;
the return days count only the people whose day has ended, in shop-local dates."""

from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from shop_bot.handlers.admin.stats import previous_span, span_of
from shop_bot.handlers.admin.stats_funnel import funnel_text
from shop_bot.handlers.admin.stats_funnel_people import chosen, newest_first, signs_of
from shop_bot.repos.span import Span
from shop_bot.services.funnel import (
    STEPS,
    Bill,
    Cohort,
    Joined,
    Play,
    Seen,
    Step,
    delta,
    funnel,
    step_people,
)

MOSCOW, BERLIN = ZoneInfo("Europe/Moscow"), ZoneInfo("Europe/Berlin")
TODAY = date(2026, 12, 4)


def at(day: date, hour: int = 10, tz: ZoneInfo = MOSCOW) -> datetime:
    """`hour` o'clock shop time of `day`, as the database keeps it (naive UTC)."""
    local = datetime(day.year, day.month, day.day, hour, tzinfo=tz)
    return local.astimezone(UTC).replace(tzinfo=None)


def back(days: int) -> date:
    return TODAY - timedelta(days=days)


def bill(uid: int, kind: str = "video", method: str = "stars", kept: bool = True) -> Bill:
    return Bill(uid, kind, method, kept, at(back(1)))


def test_each_step_counts_distinct_people_of_the_cohort() -> None:
    joined = at(back(1))
    people = tuple(Joined(uid, joined, uid == 5) for uid in range(1, 7))
    plays = (
        Play(1, joined, "free"),
        Play(1, joined, "free"),  # twice: one person
        Play(2, joined, "bonus"),
        Play(3, joined, "bought"),
    )
    bills = (
        bill(2, kept=False),  # opened, never paid
        bill(3, "game_tries"),
        bill(3, "video", "cryptobot"),
        bill(4, method="promo"),  # free: neither opened nor paid
        bill(6, "full_access", kept=False),  # refunded
    )
    found = funnel(Cohort(people, plays, bills), MOSCOW, TODAY)
    counts = {key: (step.count, step.percent) for key, step in found.steps.items()}
    assert found.came == 6
    assert counts == {
        "free": (1, 17),
        "bonus": (1, 17),
        "bought": (1, 17),
        "bill": (3, 50),
        "paid": (1, 17),
        "day1": (0, None),  # day 1 is today: not over yet
        "seen1": (0, None),
        "week": (0, None),
        "seen7": (0, None),
        "block": (1, 17),
        "videos": (0, 0),
        "games": (0, 0),
        "full_access": (0, 0),
        "nowhere": (6, 100),  # nobody opened a section
    }
    assert found.paid_kinds == {"video": 1, "game_tries": 1}


def test_an_empty_cohort_has_no_shares() -> None:
    found = funnel(Cohort(), MOSCOW, TODAY)
    assert found.came == 0 and found.paid_kinds == {}
    assert all(step.percent is None for step in found.steps.values())
    text = funnel_text("yday", found, found)
    assert "👥 Пришли 0" in text and "▲" not in text.split("\n\n")[1]
    assert "🎮 Бесплатная попытка —" in text and "🔁 Вернулись на след. день —" in text


@pytest.mark.parametrize(
    ("joined_back", "day1", "week"),
    [
        (1, None, None),  # day 1 is today
        (2, 1, None),  # day 1 was yesterday: over
        (6, 1, None),  # day 6 is today
        (7, 1, 1),  # day 6 was yesterday
    ],
)
def test_a_return_day_is_counted_once_it_has_ended(
    joined_back: int, day1: int | None, week: int | None
) -> None:
    start = back(joined_back)
    person = Joined(1, at(start), False)
    plays = (Play(1, at(start + timedelta(days=1)), "bonus"),)
    found = funnel(Cohort((person,), plays), MOSCOW, TODAY)
    for key, expected in (("day1", day1), ("week", week)):
        step = found.steps[key]
        assert step.base == (expected is not None), key  # one person, or nobody measurable
        assert step.count == (expected or 0), key


def test_the_days_are_shop_dates_and_a_paid_invoice_is_activity_too() -> None:
    # 23:30 in Moscow on the 1st is the 1st there (20:30 UTC); 00:30 on the 2nd is the next day.
    joined = at(back(3), 23)
    returned = Joined(1, joined, False)
    same_day = Joined(2, joined, False)
    paying = Joined(3, joined, False)
    plays = (
        Play(1, at(back(2), 0), "bonus"),
        Play(2, joined + timedelta(minutes=20), "bonus"),  # still day 0
    )
    bills = (Bill(3, "video", "stars", True, at(back(2), 12)),)
    found = funnel(Cohort((returned, same_day, paying), plays, bills), MOSCOW, TODAY)
    assert (found.steps["day1"].count, found.steps["day1"].base) == (2, 3)


def test_an_unpaid_or_refunded_invoice_is_no_return() -> None:
    joined = at(back(3))
    people = (Joined(1, joined, False), Joined(2, joined, False))
    bills = (
        Bill(1, "video", "stars", False, at(back(2))),
        Bill(2, "video", "stars", False, at(back(2))),
    )
    found = funnel(Cohort(people, (), bills), MOSCOW, TODAY)
    assert (found.steps["day1"].count, found.steps["day1"].base) == (0, 2)
    assert found.steps["bill"].count == 2 and found.steps["paid"].count == 0


def test_a_week_counts_any_of_days_one_to_six_but_not_day_seven() -> None:
    start = back(10)
    people = (Joined(1, at(start), False), Joined(2, at(start), False))
    plays = (
        Play(1, at(start + timedelta(days=6)), "bonus"),
        Play(2, at(start + timedelta(days=7)), "bonus"),
    )
    found = funnel(Cohort(people, plays), MOSCOW, TODAY)
    assert (found.steps["week"].count, found.steps["week"].percent) == (1, 50)


def test_return_days_in_a_zone_with_clock_changes() -> None:
    # Sunday 29 March 2026 lost an hour in Berlin; 23:30 that night is still the 29th.
    joined = Joined(1, at(date(2026, 3, 29), 23, BERLIN), False)
    plays = (Play(1, at(date(2026, 3, 30), 0, BERLIN), "free"),)
    found = funnel(Cohort((joined,), plays), BERLIN, date(2026, 4, 1))
    assert (found.steps["day1"].count, found.steps["day1"].base) == (1, 1)
    early = funnel(Cohort((joined,), plays), BERLIN, date(2026, 3, 31))
    assert early.steps["day1"].base == 1  # the 30th has ended on the 31st
    assert funnel(Cohort((joined,), plays), BERLIN, date(2026, 3, 30)).steps["day1"].base == 0


def test_the_share_rounds_half_up_and_the_delta_is_in_points() -> None:
    assert Step("x", 1, 8).percent == 13  # 12.5
    assert Step("x", 1, 6).percent == 17 and Step("x", 0, 3).percent == 0
    assert delta(Step("x", 1, 2), Step("x", 1, 4)) == 25
    assert delta(Step("x", 1, 4), Step("x", 1, 2)) == -25
    assert delta(Step("x", 1, 2), Step("x", 0, 0)) is None
    assert delta(Step("x", 0, 0), Step("x", 1, 2)) is None
    assert delta(Step("x", 1, 2), None) is None


def test_some_measurable_people_are_shown_out_of_how_many() -> None:
    people = (Joined(1, at(back(3)), False), Joined(2, at(back(0)), False))
    plays = (Play(1, at(back(2)), "free"),)
    text = funnel_text("d7", funnel(Cohort(people, plays), MOSCOW, TODAY), None)
    assert "🔁 Вернулись на след. день 1 из 1 (100%)" in text
    assert "📅 Вернулись за неделю ещё рано" in text
    assert "▲▼" not in text and "·" not in text


def test_the_previous_span_is_the_same_length_just_before() -> None:
    now = datetime(2026, 12, 4, 20, 30, tzinfo=UTC)  # 23:30 on the 4th in Moscow

    def utc(day: int, month: int = 12) -> datetime:
        return datetime(2026, month, day, 21) - timedelta(days=1)  # 00:00 Moscow of `day`

    assert previous_span("today", now, MOSCOW) == Span(utc(3), utc(4))
    assert previous_span("yday", now, MOSCOW) == Span(utc(2), utc(3))
    assert previous_span("d7", now, MOSCOW) == Span(utc(21, 11), utc(28, 11))
    assert previous_span("d30", now, MOSCOW) == Span(utc(6, 10), utc(5, 11))
    assert previous_span("all", now, MOSCOW) is None


@pytest.mark.parametrize("period", ["today", "yday", "d7", "d30"])
@pytest.mark.parametrize("now", [datetime(2026, 3, 31, 10, tzinfo=UTC), datetime(2026, 11, 1)])
def test_the_previous_span_ends_where_the_period_starts(period: str, now: datetime) -> None:
    now = now.replace(tzinfo=UTC)
    current, previous = span_of(period, now, BERLIN), previous_span(period, now, BERLIN)
    assert previous is not None and previous.since is not None and previous.until is not None
    assert previous.until == current.since  # no gap, no overlap
    assert current.since is not None
    days = (current.until or midnight_after(now)) - current.since
    local = [m.replace(tzinfo=UTC).astimezone(BERLIN) for m in (previous.since, previous.until)]
    assert all((m.hour, m.minute) == (0, 0) for m in local)  # whole days, also over a DST change
    assert (local[1].date() - local[0].date()).days == round(days / timedelta(days=1))


def midnight_after(now: datetime) -> datetime:
    """00:00 Berlin after `now`, naive UTC: the end of today."""
    tomorrow = now.astimezone(BERLIN).date() + timedelta(days=1)
    local = datetime(tomorrow.year, tomorrow.month, tomorrow.day, tzinfo=BERLIN)
    return local.astimezone(UTC).replace(tzinfo=None)


def mixed() -> Cohort:
    """Four came three days ago (their next day has ended), one today (it has not)."""
    old, new = at(back(3)), at(back(0))
    people = (*(Joined(uid, old, uid == 4) for uid in (1, 2, 3, 4)), Joined(5, new, False))
    plays = (
        Play(1, old, "free"),
        Play(1, at(back(2)), "bonus"),  # came back the next day
        Play(2, old, "bought"),
        Play(5, new, "free"),
        Play(99, old, "free"),  # not of the cohort
    )
    bills = (
        Bill(2, "video", "stars", True, old),
        Bill(3, "video", "cryptobot", False, old),  # opened, never paid
        Bill(4, "video", "promo", True, old),  # free: neither
    )
    seen = (Seen(1, at(back(2))), Seen(3, at(back(2))), Seen(4, old))  # 3 only looked around
    return Cohort(people, plays, bills, seen=seen)


def test_the_people_of_each_step_are_the_ones_counted() -> None:
    sets = step_people(mixed(), MOSCOW, TODAY)
    everyone = frozenset({1, 2, 3, 4, 5})
    assert list(sets) == list(STEPS)
    assert {key: set(doers.did) for key, doers in sets.items()} == {
        "free": {1, 5},
        "bonus": {1},
        "bought": {2},
        "bill": {2, 3},
        "paid": {2},
        "day1": {1},
        "seen1": {1, 3},
        "week": set(),
        "seen7": set(),
        "block": {4},
        "videos": set(),
        "games": set(),
        "full_access": set(),
        "nowhere": set(everyone),
    }
    assert sets["day1"].base == {1, 2, 3, 4} and sets["week"].base == frozenset()
    assert (sets["seen1"].base, sets["seen7"].base) == (sets["day1"].base, sets["week"].base)
    later = ("day1", "seen1", "week", "seen7")
    assert all(sets[key].base == everyone for key in STEPS if key not in later)
    found = funnel(mixed(), MOSCOW, TODAY)
    for key, doers in sets.items():
        assert (found.steps[key].count, found.steps[key].base) == (len(doers.did), len(doers.base))


def test_the_filters_split_the_base_and_unpaid_is_billed_minus_paid() -> None:
    sets = step_people(mixed(), MOSCOW, TODAY)
    for key in STEPS:
        did, rest = chosen(sets, key, "d"), chosen(sets, key, "n")
        assert did | rest == sets[key].base and not did & rest
    assert chosen(sets, "bill", "u") == {3} == sets["bill"].did - sets["paid"].did
    assert chosen(sets, "day1", "n") == {2, 3, 4}  # 5 came today: not measurable yet


def test_a_line_has_the_signs_of_the_steps_done_and_the_newest_come_first() -> None:
    sets = step_people(mixed(), MOSCOW, TODAY)
    assert signs_of(1, sets) == "🎮 🎁 🔁 👣" and signs_of(2, sets) == "🎟 🧾 💵"
    assert signs_of(4, sets) == "🚫" and signs_of(99, sets) == ""
    order = [joined.user_id for joined in newest_first(mixed().people, frozenset({1, 3, 4, 5}))]
    assert order == [5, 4, 3, 1]
