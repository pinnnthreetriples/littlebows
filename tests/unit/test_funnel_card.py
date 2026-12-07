"""The picture of «📈 Воронка»: the same steps as the text, a bar of each share, the changes in
percentage points where the text has arrows, and how many came against the same time before."""

from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo

from shop_bot.handlers.admin.stats_funnel import ACTIONS, LATER, WHERE, Tracking
from shop_bot.handlers.admin.stats_funnel_card import (
    came_until,
    funnel_card,
    kinds_note,
    line_value,
)
from shop_bot.handlers.admin.stats_picture import frame_of
from shop_bot.repos.span import Span
from shop_bot.services.funnel import STEPS, Cohort, Funnel, Joined, Step

TZ = ZoneInfo("Europe/Moscow")
NOW = datetime(2026, 12, 7, 9, 0, tzinfo=UTC)  # 12:00 in Moscow


def _funnel(came: int, counts: dict[str, int], base: dict[str, int] | None = None) -> Funnel:
    base = base or {}
    steps = {key: Step(key, counts.get(key, 0), base.get(key, came)) for key in STEPS}
    return Funnel(came, steps, {"video": 3, "full_access": 1})


def _lines(card, title: str) -> dict[str, tuple[str, float | None, str]]:
    rank = next(rank for rank in card.ranks if rank.title == title)
    return {line.label: (line.value, line.change, line.tone) for line in rank.lines}


def test_the_values_read_as_the_text() -> None:
    assert line_value(Step("paid", 5, 46), 46) == "5 · 11%"
    assert line_value(Step("day1", 12, 40), 46) == "12 из 40 · 30%"
    assert line_value(Step("day1", 0, 0), 46) == "ещё рано"
    assert line_value(Step("paid", 0, 0), 0) == "—"


def test_the_card_has_the_steps_of_the_screen_with_their_changes() -> None:
    found = _funnel(46, {"paid": 5, "block": 31, "nowhere": 6, "day1": 12}, {"day1": 40})
    before = _funnel(40, {"paid": 2, "block": 10, "nowhere": 8, "day1": 10})
    card = funnel_card(frame_of("d7", NOW, TZ), found, before, 41, None)
    assert card.badge == "ВОРОНКА" and card.heading == "7 дней"
    hero = card.tiles[0]
    assert (hero.value, round(hero.change or 0)) == ("46", 12)
    assert [len(rank.lines) for rank in card.ranks] == [len(WHERE), len(ACTIONS), len(LATER)]
    actions = _lines(card, "Что сделали")
    assert actions["Оплатили"] == ("5 · 11%", 6, "gold")  # 11% against 5%
    later = _lines(card, "Потом")
    assert later["Заблокировали бота"] == ("31 · 67%", None, "rose")  # a state: no change
    assert later["Вернулись на след. день"][2] == "mint"
    assert _lines(card, "Куда зашли")["Никуда"][2] == "rose"
    nowhere = next(line for line in card.ranks[0].lines if line.label == "Никуда")
    assert nowhere.worse_up and nowhere.change == -7  # 13% against 20%: good news
    assert all(rank.unit == " п.п." for rank in card.ranks)


def test_the_visits_have_no_changes_before_the_tracking_and_say_since_when() -> None:
    found, before = _funnel(10, {"videos": 5}), _funnel(10, {"videos": 2})
    tracking = Tracking(date(2026, 12, 5), note=True, arrows=False)
    card = funnel_card(frame_of("d7", NOW, TZ), found, before, None, tracking)
    where = next(rank for rank in card.ranks if rank.title == "Куда зашли")
    assert where.note == "с 05.12"
    assert all(line.change is None for line in where.lines)
    assert card.tiles[0].change is None


def test_all_time_has_nothing_to_compare_with() -> None:
    card = funnel_card(frame_of("all", NOW, TZ), _funnel(3, {"paid": 1}), None, None, None)
    assert all(line.change is None for rank in card.ranks for line in rank.lines)


def test_the_payers_kinds_go_on_the_actions_panel() -> None:
    assert kinds_note(_funnel(3, {})) == "видео 3 · доступ 1"


def test_came_before_is_counted_until_the_same_time() -> None:
    people = tuple(
        Joined(n, datetime(2026, 12, 6, hour), False) for n, hour in enumerate((5, 9, 15))
    )
    cohort = Cohort(people)
    assert came_until(cohort, Span(datetime(2026, 12, 5, 21), datetime(2026, 12, 6, 9))) == 1
    assert came_until(cohort, Span(datetime(2026, 12, 5, 21), None)) == 3
    assert came_until(None, Span()) is None and came_until(cohort, None) is None
