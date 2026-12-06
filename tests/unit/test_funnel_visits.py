"""«Куда зашли»: the people of the cohort by the section they first opened; a visit of someone
outside the cohort does not count, «Никуда» is the cohort without any of the three."""

from datetime import date, datetime
from zoneinfo import ZoneInfo

from shop_bot.handlers.admin.stats_funnel_people import chosen, signs_of
from shop_bot.services.funnel import STEPS, Cohort, Joined, Visit, funnel, step_people

MOSCOW = ZoneInfo("Europe/Moscow")
TODAY = date(2026, 12, 4)
JOINED = datetime(2026, 12, 3, 7)


def _cohort() -> Cohort:
    people = tuple(Joined(uid, JOINED, False) for uid in range(1, 7))
    visits = (
        Visit(1, "videos"),
        Visit(2, "videos"),
        Visit(2, "games"),
        Visit(3, "games"),
        Visit(3, "full_access"),
        Visit(4, "videos"),
        Visit(99, "videos"),  # not of the cohort
        Visit(98, "games"),
    )
    return Cohort(people, visits=visits)


def test_each_section_counts_the_distinct_people_who_opened_it() -> None:
    found = funnel(_cohort(), MOSCOW, TODAY)
    counts = {key: (found.steps[key].count, found.steps[key].base) for key in STEPS[-4:]}
    assert counts == {"videos": (3, 6), "games": (2, 6), "full_access": (1, 6), "nowhere": (2, 6)}
    assert found.steps["videos"].percent == 50 and found.steps["nowhere"].percent == 33


def test_nowhere_is_everyone_minus_whoever_opened_any_of_the_three() -> None:
    sets = step_people(_cohort(), MOSCOW, TODAY)
    assert sets["videos"].did == {1, 2, 4}
    assert sets["games"].did == {2, 3}
    assert sets["full_access"].did == {3}
    assert sets["nowhere"].did == {5, 6}
    assert sets["nowhere"].base == {1, 2, 3, 4, 5, 6}
    assert chosen(sets, "nowhere", "n") == {1, 2, 3, 4}


def test_a_cohort_without_visits_is_all_nowhere_and_the_signs_stay_as_they_were() -> None:
    cohort = Cohort(tuple(Joined(uid, JOINED, False) for uid in (1, 2)))
    sets = step_people(cohort, MOSCOW, TODAY)
    assert sets["nowhere"].did == {1, 2} and sets["videos"].did == frozenset()
    assert signs_of(1, sets) == ""  # a line of a list does not carry the visit signs
