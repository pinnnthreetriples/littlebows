"""The card picture: drawn for any numbers, and the words and numbers it is made of."""

import io
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from PIL import Image

from shop_bot.handlers.admin.stats_picture import (
    chart_days,
    money_change,
    money_value,
    same_time_before,
    subtitle,
)
from shop_bot.repos.span import Span
from shop_bot.repos.stats import Money
from shop_bot.services.cards.draw import WIDTH, render
from shop_bot.services.cards.model import Card, Series, Tile, change, stack

TODAY = date(2026, 12, 6)
TILES = (
    Tile("Выручка", "812 Stars · $14.50", 23.0),
    Tile("Новые", "46", 12.0),
    Tile("Активные", "31", -4.2),
    Tile("Видео", "128"),
)


def _days(n: int) -> tuple[date, ...]:
    return tuple(TODAY - timedelta(days=k) for k in range(n - 1, -1, -1))


def _size(png: bytes) -> tuple[int, int]:
    with Image.open(io.BytesIO(png)) as image:
        assert image.format == "PNG"
        return image.size


def test_a_card_without_bars_is_shorter_than_one_with_them() -> None:
    bare = _size(render(Card("СТАТИСТИКА", "Сегодня", "06.12", stack(TILES))))
    series = Series("Новые по дням", _days(7), (5, 8, 3, 12, 6, 7, 5), "46")
    full = _size(
        render(Card("СТАТИСТИКА", "7 дней", "30.11 – 06.12", stack(TILES, series, series)))
    )
    assert bare[0] == full[0] == WIDTH
    assert bare[1] < full[1]


@pytest.mark.parametrize(
    "values",
    [
        (0,) * 30,  # a month with nothing
        tuple(range(30)),
        (10**9,) + (0,) * 29,  # one huge day
        (),
    ],
)
def test_any_numbers_are_drawn(values: tuple[int, ...]) -> None:
    series = Series("Выручка по дням, Stars", _days(len(values)), values, "x")
    huge = Tile("Выручка", "999999999 Stars · $9999999.99", 123456.0)
    assert _size(render(Card("СТАТИСТИКА", "30 дней", "", stack((huge,), series))))[0] == WIDTH


def test_the_same_numbers_give_the_same_key() -> None:
    card = Card("СТАТИСТИКА", "Сегодня", "06.12", stack(TILES))
    assert card.key("stats") == Card("СТАТИСТИКА", "Сегодня", "06.12", stack(TILES)).key("stats")
    assert card.key("stats") != Card("СТАТИСТИКА", "Вчера", "05.12", stack(TILES)).key("stats")
    assert card.key("stats").startswith("stats:")


def test_change_is_a_percent_of_the_period_before() -> None:
    assert change(12, 10) == 20
    assert change(5, 10) == -50
    assert change(5, 0) is None and change(5, None) is None


def test_money_shows_only_the_currencies_that_came_in() -> None:
    assert money_value(Money(812, 1450)) == "812 Stars · $14.50"
    assert money_value(Money(812, 0)) == "812 Stars"
    assert money_value(Money(0, 1450)) == "$14.50"
    assert money_value(Money()) == "0"


def test_money_change_is_in_stars_unless_there_were_none() -> None:
    assert money_change(Money(30, 0), Money(20, 0)) == 50
    assert money_change(Money(0, 300), Money(0, 200)) == 50
    assert money_change(Money(10, 0), None) is None


def test_bars_cover_whole_days_ending_today() -> None:
    assert chart_days("today", TODAY) == chart_days("yday", TODAY) == ()
    week = chart_days("d7", TODAY)
    assert len(week) == 7 and week[0] == date(2026, 11, 30) and week[-1] == TODAY
    assert len(chart_days("d30", TODAY)) == 30
    assert len(chart_days("all", TODAY)) == 30


def test_the_subtitle_names_the_period_and_its_days() -> None:
    assert subtitle("today", TODAY) == "06.12"
    assert subtitle("yday", TODAY) == "05.12"
    assert subtitle("d7", TODAY) == "30.11 – 06.12"
    assert subtitle("all", TODAY) == "по дням — последние 30 дней"


def test_today_is_compared_with_yesterday_until_the_same_hour() -> None:
    tz = ZoneInfo("Europe/Moscow")
    now = datetime(2026, 12, 6, 7, 0, tzinfo=UTC)  # 10:00 in Moscow
    before = same_time_before("today", now, tz)
    assert before == Span(datetime(2026, 12, 4, 21, 0), datetime(2026, 12, 5, 7, 0))
    week = same_time_before("d7", now, tz)
    assert week == Span(datetime(2026, 11, 22, 21, 0), datetime(2026, 11, 29, 7, 0))
    whole = same_time_before("yday", now, tz)
    assert whole == Span(datetime(2026, 12, 3, 21, 0), datetime(2026, 12, 4, 21, 0))
    assert same_time_before("all", now, tz) is None


def test_a_card_with_only_the_big_number_and_a_mint_series() -> None:
    series = Series("Новые по дням", _days(3), (1, 0, 2), "3", tone="mint")
    one = _size(render(Card("СТАТИСТИКА", "Вчера", "05.12", stack(TILES[:1], series))))
    assert one[0] == WIDTH


def test_three_digit_changes_still_fit_the_small_tiles() -> None:
    wide = (
        Tile("Выручка", "1 Stars", 9999.0),
        Tile("Новые", "1", 950.0),
        Tile("Активные", "1", -100.0),
        Tile("Видео", "1", 120.0),
    )
    assert _size(render(Card("СТАТИСТИКА", "Сегодня", "06.12", stack(wide))))[0] == WIDTH
