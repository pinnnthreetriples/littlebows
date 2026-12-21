"""services/video_counts.py: the owner's numbers go into the screen text, unset ones take their
line away, and the formatting of the text stays on its words."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from aiogram.types import MessageEntity

from shop_bot.services.entities import utf16_len
from shop_bot.services.rich import Parts, rich_html
from shop_bot.services.video_counts import (
    bought_for,
    canonical_daily,
    fill,
    format_daily,
    parse_daily,
    shown,
    split_counts,
)

TZ = ZoneInfo("Europe/Moscow")

TEXT = "Архив 🎬\n\nКупили: {bought}\nЕсть: {stock}\nВыдача: сразу\n\nВыберите:"


def _bold(text: str, word: str) -> MessageEntity:
    at = text.index(word)
    return MessageEntity(type="bold", offset=utf16_len(text[:at]), length=utf16_len(word))


def _words(text: str, entities: list[MessageEntity]) -> list[str]:
    units = text.encode("utf-16-le")
    return [units[e.offset * 2 : (e.offset + e.length) * 2].decode("utf-16-le") for e in entities]


def test_numbers_are_shown_with_spaced_thousands() -> None:
    assert shown("1240") == "1 240"
    assert shown("380") == "380"
    assert shown("1000000") == "1 000 000"
    assert shown("") == ""


def test_both_numbers_set_fill_their_lines() -> None:
    text, _ = fill(TEXT, [], {"bought": "1 240", "stock": "380"})
    assert text == "Архив 🎬\n\nКупили: 1 240\nЕсть: 380\nВыдача: сразу\n\nВыберите:"


def test_an_unset_number_takes_its_whole_line_away() -> None:
    text, _ = fill(TEXT, [], {"bought": "", "stock": "380"})
    assert text == "Архив 🎬\n\nЕсть: 380\nВыдача: сразу\n\nВыберите:"
    text, _ = fill(TEXT, [], {"bought": "", "stock": ""})
    assert text == "Архив 🎬\n\nВыдача: сразу\n\nВыберите:"


def test_a_text_the_owner_wrote_without_placeholders_stays_as_it_is() -> None:
    assert fill("Просто текст", [], {"bought": "", "stock": ""}) == ("Просто текст", [])


def test_an_unset_number_on_the_last_line_takes_the_line_break_before_it() -> None:
    text, _ = fill("Видео\nЕсть: {stock}", [], {"bought": "", "stock": ""})
    assert text == "Видео"


def test_formatting_moves_with_its_words_and_leaves_with_a_cut_line() -> None:
    entities = [
        _bold(TEXT, "Архив"),
        _bold(TEXT, "Купили"),
        _bold(TEXT, "Есть"),
        _bold(TEXT, "Выберите"),
    ]
    text, kept = fill(TEXT, entities, {"bought": "", "stock": "12 345"})
    assert _words(text, kept) == ["Архив", "Есть", "Выберите"]


def test_formatting_around_a_number_covers_the_number() -> None:
    entities = [_bold(TEXT, "Есть: {stock}")]
    text, kept = fill(TEXT, entities, {"bought": "1", "stock": "12 345"})
    assert _words(text, kept) == ["Есть: 12 345"]


def test_canonical_and_parse_daily_accept_single_range_and_dash() -> None:
    assert canonical_daily("-") == ""
    assert canonical_daily("8") == "8"
    assert canonical_daily("0") == "0"
    assert canonical_daily("6-10") == "6-10"
    assert canonical_daily(" 6 – 10 ") == "6-10"
    assert canonical_daily("6—10") == "6-10"
    assert canonical_daily("7-7") == "7"
    assert canonical_daily("0-5") == "0-5"
    assert parse_daily("") is None
    assert parse_daily("8") == (8, 8)
    assert parse_daily("6-10") == (6, 10)
    assert format_daily("") == ""
    assert format_daily("8") == "8"
    assert format_daily("6-10") == "6–10"
    assert format_daily("1000-2500") == "1 000–2 500"


@pytest.mark.parametrize("raw", ["", "много", "10-6", "-5", "1-2-3", "1000000000", "6-1000000000"])
def test_canonical_daily_rejects_invalid_values(raw: str) -> None:
    with pytest.raises(ValueError):
        canonical_daily(raw)


def test_bought_for_is_static_without_daily_growth() -> None:
    at = datetime(2026, 12, 21, 15, 30, tzinfo=TZ)
    assert bought_for(263, None, at) == 263
    assert bought_for(263, (0, 0), at) == 263


def test_bought_for_resets_to_start_on_first_day_midnight() -> None:
    assert bought_for(20, (6, 10), datetime(2026, 12, 1, 0, 0, 0, tzinfo=TZ)) == 20
    assert bought_for(0, (6, 10), datetime(2026, 12, 1, 0, 0, 0, tzinfo=TZ)) == 0
    assert bought_for(20, (6, 10), datetime(2027, 1, 1, 0, 0, 0, tzinfo=TZ)) == 20


def test_bought_for_grows_within_daily_bounds_and_is_monotonic() -> None:
    start_of_month = datetime(2026, 12, 1, 0, 0, 0, tzinfo=TZ)
    prev = bought_for(20, (6, 10), start_of_month)
    for hour in range(1, 24 * 5):
        current = bought_for(20, (6, 10), start_of_month + timedelta(hours=hour))
        assert current >= prev
        prev = current
    # Each completed day adds between 6 and 10 inclusive.
    for day in range(1, 31):
        at_start = bought_for(20, (6, 10), datetime(2026, 12, day, 0, 0, 0, tzinfo=TZ))
        at_next = bought_for(20, (6, 10), datetime(2026, 12, day + 1, 0, 0, 0, tzinfo=TZ))
        assert 6 <= at_next - at_start <= 10


def test_bought_for_handles_midnight_boundary_monotonically() -> None:
    end_of_day = datetime(2026, 12, 14, 23, 59, 59, tzinfo=TZ)
    next_midnight = datetime(2026, 12, 15, 0, 0, 0, tzinfo=TZ)
    assert bought_for(20, (6, 10), next_midnight) >= bought_for(20, (6, 10), end_of_day)
    assert bought_for(20, (500, 1000), next_midnight) >= bought_for(20, (500, 1000), end_of_day)


def test_bought_for_fixed_daily_and_different_months() -> None:
    at = datetime(2026, 12, 11, 0, 0, 0, tzinfo=TZ)
    assert bought_for(20, (8, 8), at) == 20 + 10 * 8
    dec_totals = [
        bought_for(0, (6, 10), datetime(2026, 12, d, 0, 0, 0, tzinfo=TZ)) for d in range(2, 20)
    ]
    jan_totals = [
        bought_for(0, (6, 10), datetime(2027, 1, d, 0, 0, 0, tzinfo=TZ)) for d in range(2, 20)
    ]
    assert dec_totals != jan_totals


def test_bought_for_huge_daily_range_is_fast_and_within_bounds() -> None:
    midday = datetime(2026, 12, 10, 12, 0, 0, tzinfo=TZ)
    value = bought_for(50, (100_000, 500_000), midday)
    assert 50 + 9 * 100_000 <= value <= 50 + 10 * 500_000


def test_split_counts_moves_stats_outside_quote_with_bold_labels_and_code_numbers() -> None:
    source = (
        "🎬 Купить видео\n\n"
        "В нашем архиве 5000+ уникальных видео.\n\n"
        "Купили за месяц: {bought}\n"
        "В наличии: {stock}\n"
        "Выдача: сразу после успешной оплаты"
    )
    body, tail = split_counts(source, [], {"bought": "263", "stock": "5 876"})
    assert body == ("🎬 Купить видео\n\nВ нашем архиве 5000+ уникальных видео.", [])
    full = f"{body[0]}\n\n{tail[0]}"
    html = rich_html(Parts(body=body, tail=tail), full)
    assert html == (
        "<h3>🎬 Купить видео</h3>"
        "<blockquote>В нашем архиве 5000+ уникальных видео.</blockquote>"
        "<p><b>Купили за месяц:</b> <code>263</code><br>"
        "<b>В наличии:</b> <code>5 876</code><br>"
        "<b>Выдача:</b> сразу после успешной оплаты</p>"
    )


def test_split_counts_keeps_delivery_bold_outside_quote_when_numbers_unset() -> None:
    source = (
        "🎬 Купить видео\n\n"
        "В нашем архиве 5000+ уникальных видео.\n\n"
        "Купили за месяц: {bought}\n"
        "В наличии: {stock}\n"
        "Выдача: сразу после успешной оплаты\n\n"
        "Выбери количество:"
    )
    body, tail = split_counts(source, [], {"bought": "", "stock": ""})
    full = f"{body[0]}\n\n{tail[0]}"
    html = rich_html(Parts(body=body, tail=tail), full)
    assert html == (
        "<h3>🎬 Купить видео</h3>"
        "<blockquote>В нашем архиве 5000+ уникальных видео.</blockquote>"
        "<p><b>Выдача:</b> сразу после успешной оплаты</p>"
        "<p>Выбери количество:</p>"
    )
