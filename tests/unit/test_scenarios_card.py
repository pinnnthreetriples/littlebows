"""The picture of «🎬 Сценарии»: a panel per scenario with the shares of the text, the started
first, at most a few, and how many started against the same time before."""

from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from shop_bot.db.models.scenarios import NewbieScenario
from shop_bot.handlers.admin.stats_picture import frame_of
from shop_bot.handlers.admin.stats_scenarios_card import (
    SHOWN,
    part,
    scenarios_card,
    shown,
    spin_label,
)
from shop_bot.repos.scenarios import OfferRow, RunRow
from shop_bot.repos.stats import Money
from shop_bot.services.games.scenarios import EMPTY, TRY1, TRY3, VIDEO

TZ = ZoneInfo("Europe/Moscow")
NOW = datetime(2026, 12, 7, 9, 0, tzinfo=UTC)
NAIVE = NOW.replace(tzinfo=None)


def _scenario(sid: int, title: str, steps: list[str], enabled: bool = True) -> NewbieScenario:
    return NewbieScenario(id=sid, title=title, steps=steps, enabled=enabled)


A = _scenario(1, "Сценарий А", [TRY1, TRY3, EMPTY, EMPTY, VIDEO])
B = _scenario(2, "Сценарий Б", [TRY3, EMPTY, EMPTY, VIDEO], enabled=False)
RUNS = [
    RunRow(1, 5, True, NAIVE),
    RunRow(1, 3, False, NAIVE),
    RunRow(1, 2, False, NAIVE - timedelta(days=2)),
    RunRow(1, 1, False, NAIVE - timedelta(hours=25)),
]
OFFERS = [OfferRow(1, True, Money(80, 0), True), OfferRow(1, False, Money(), False)]


def _lines(card, title: str) -> dict[str, str]:
    rank = next(rank for rank in card.ranks if rank.title == title)
    return {line.label: line.value for line in rank.lines}


def test_the_words_of_a_line() -> None:
    assert spin_label(2, TRY3) == "Спин 2 · +3"
    assert spin_label(5, VIDEO) == "Спин 5 · видео"
    assert part(3, 4) == "3 · 75%" and part(0, 0) == "0"


def test_a_scenario_panel_has_the_numbers_of_the_text() -> None:
    card = scenarios_card(frame_of("d7", NOW, TZ), [A, B], (RUNS, OFFERS, NAIVE), 2)
    assert card.badge == "СЦЕНАРИИ" and card.tiles[0].value == "4"
    assert card.tiles[0].change == 100
    lines = _lines(card, "Сценарий А")
    assert lines == {
        "Спин 1 · +1": "4",
        "Спин 2 · +3": "3 · 75%",
        "Спин 3 · пусто": "2 · 50%",
        "Спин 4 · пусто": "1 · 25%",
        "Получили видео": "1 · 25%",
        "Оффер показан": "2 · 50%",
        "Купили · 80 Stars": "1 · 50%",
    }
    playing, dropped, used = card.tiles[1:4]
    assert (playing.value, dropped.value, used.value) == ("1", "2", "1")
    assert card.ranks[0].badge == "ВКЛЮЧЁН"


def test_a_switched_off_scenario_nobody_started_is_left_out() -> None:
    card = scenarios_card(frame_of("today", NOW, TZ), [A, B], (RUNS, [], NAIVE), None)
    assert [rank.title for rank in card.ranks] == ["Сценарий А"]
    assert _lines(card, "Сценарий А")["Оффер показан"] == "0"
    assert card.tiles[0].change is None


def test_an_empty_switched_on_scenario_shows_nobody_started() -> None:
    card = scenarios_card(frame_of("today", NOW, TZ), [A], ([], [], NAIVE), 0)
    assert _lines(card, "Сценарий А") == {"Начали": "0"}


def test_the_started_go_first_and_only_a_few_are_drawn() -> None:
    many = [_scenario(n, f"С{n}", [TRY1, VIDEO]) for n in range(1, SHOWN + 3)]
    runs = [RunRow(SHOWN + 2, 1, False, NAIVE)]
    picked = shown(many, runs)
    assert len(picked) == SHOWN and picked[0].id == SHOWN + 2
