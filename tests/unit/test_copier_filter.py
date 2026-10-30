from __future__ import annotations

from datetime import UTC, datetime

import pytest

from shop_bot.services.copier.filter import (
    DeletionFilter,
    format_post_ids,
    merge_date_ranges,
    parse_deletion_rules,
)


def test_format_post_ids() -> None:
    assert format_post_ids([]) == ""
    assert format_post_ids({5}) == "5"
    assert format_post_ids({12, 15, 20, 21, 22, 23, 24, 25}) == "12, 15, 20-25"


def test_merge_date_ranges() -> None:
    r1 = (datetime(2024, 9, 1), datetime(2024, 9, 15, 23, 59, 59))
    r2 = (datetime(2024, 9, 10), datetime(2024, 9, 20, 23, 59, 59))
    r3 = (datetime(2024, 10, 1), datetime(2024, 10, 5, 23, 59, 59))
    merged = merge_date_ranges([r2, r1, r3])
    assert len(merged) == 2
    assert merged[0] == (datetime(2024, 9, 1), datetime(2024, 9, 20, 23, 59, 59))
    assert merged[1] == r3


def test_parse_months_ru_and_en() -> None:
    f_ru = parse_deletion_rules("сентябрь 2024")
    assert len(f_ru.date_ranges) == 1
    assert f_ru.date_ranges[0][0] == datetime(2024, 9, 1, 0, 0)
    assert f_ru.date_ranges[0][1] == datetime(2024, 9, 30, 23, 59, 59, 999999)

    f_en = parse_deletion_rules("october 2024")
    assert f_en.date_ranges[0][0] == datetime(2024, 10, 1, 0, 0)
    assert f_en.date_ranges[0][1] == datetime(2024, 10, 31, 23, 59, 59, 999999)

    # Without year uses current year
    cur_year = datetime.now().year
    f_dec = parse_deletion_rules("декабрь")
    assert f_dec.date_ranges[0][0].year == cur_year
    assert f_dec.date_ranges[0][0].month == 12

    # Leap year february
    f_leap = parse_deletion_rules("февраль 2024")
    assert f_leap.date_ranges[0][1].day == 29
    f_non_leap = parse_deletion_rules("февраль 2023")
    assert f_non_leap.date_ranges[0][1].day == 28


def test_parse_date_ranges() -> None:
    f1 = parse_deletion_rules("01.09.2024 - 15.09.2024")
    assert f1.date_ranges[0] == (
        datetime(2024, 9, 1, 0, 0),
        datetime(2024, 9, 15, 23, 59, 59, 999999),
    )

    f2 = parse_deletion_rules("2024-09-01 - 2024-09-15")
    assert f2.date_ranges[0] == (
        datetime(2024, 9, 1, 0, 0),
        datetime(2024, 9, 15, 23, 59, 59, 999999),
    )

    f3 = parse_deletion_rules("с 01.09.2024 по 15.09.2024")
    assert f3.date_ranges[0][0] == datetime(2024, 9, 1, 0, 0)

    f4 = parse_deletion_rules("01.09.2024 .. 15.09.2024")
    assert f4.date_ranges[0][0] == datetime(2024, 9, 1, 0, 0)

    # Swapped dates
    f5 = parse_deletion_rules("15.09.2024 - 01.09.2024")
    assert f5.date_ranges[0][0] == datetime(2024, 9, 1, 0, 0)
    assert f5.date_ranges[0][1] == datetime(2024, 9, 15, 23, 59, 59, 999999)


def test_parse_single_dates() -> None:
    f1 = parse_deletion_rules("15.10.2024")
    assert f1.date_ranges[0] == (
        datetime(2024, 10, 15, 0, 0),
        datetime(2024, 10, 15, 23, 59, 59, 999999),
    )

    f2 = parse_deletion_rules("2024-10-15")
    assert f2.date_ranges[0][0] == datetime(2024, 10, 15, 0, 0)

    f3 = parse_deletion_rules("посты за 15.10.2024")
    assert f3.date_ranges[0][0] == datetime(2024, 10, 15, 0, 0)


def test_parse_posts() -> None:
    f1 = parse_deletion_rules("посты 12, 15, 20-25")
    assert f1.post_ids == {12, 15, 20, 21, 22, 23, 24, 25}

    f2 = parse_deletion_rules("post 123")
    assert f2.post_ids == {123}

    f3 = parse_deletion_rules("https://t.me/c/123456/789")
    assert f3.post_ids == {789}

    f4 = parse_deletion_rules("ID: 100-103")
    assert f4.post_ids == {100, 101, 102, 103}

    f5 = parse_deletion_rules("посты №45, 48")
    assert f5.post_ids == {45, 48}


def test_parse_multiline_and_mixed() -> None:
    raw = """
    • сентябрь 2024
    • 10.10.2024 - 15.10.2024
    • посты 12, 15, 20-22
    • https://t.me/channel/99
    """
    f = parse_deletion_rules(raw)
    assert len(f.date_ranges) == 2
    assert f.post_ids == {12, 15, 20, 21, 22, 99}


def test_parse_comma_separated() -> None:
    f = parse_deletion_rules("сентябрь 2024, октябрь 2024, посты 12, 15")
    assert len(f.date_ranges) == 1  # September + October are merged into continuous range
    assert f.date_ranges[0] == (
        datetime(2024, 9, 1, 0, 0),
        datetime(2024, 10, 31, 23, 59, 59, 999999),
    )
    assert f.post_ids == {12, 15}


def test_should_delete_logic() -> None:
    filt = parse_deletion_rules("сентябрь 2024\nпосты 45, 48")

    # Match by post_id
    assert filt.should_delete(datetime(2024, 1, 1), 45) is True
    assert filt.should_delete(datetime(2024, 1, 1), 48) is True
    assert filt.should_delete(datetime(2024, 1, 1), 46) is False

    # Match by date within September (naive and timezone-aware)
    assert filt.should_delete(datetime(2024, 9, 15, 12, 0), 100) is True
    assert filt.should_delete(datetime(2024, 9, 15, 12, 0, tzinfo=UTC), 100) is True

    # Outside September
    assert filt.should_delete(datetime(2024, 10, 1, 0, 0), 100) is False
    assert filt.should_delete(datetime(2024, 8, 31, 20, 59, tzinfo=UTC), 100) is False
    assert filt.should_delete(datetime(2024, 8, 31, 21, 0, tzinfo=UTC), 100) is True
    assert filt.should_delete(datetime(2024, 9, 30, 20, 59, tzinfo=UTC), 100) is True
    assert filt.should_delete(datetime(2024, 9, 30, 21, 0, tzinfo=UTC), 100) is False


def test_serialization_and_summary() -> None:
    filt = parse_deletion_rules("сентябрь 2024\nпосты 12, 15, 20-22")
    data = filt.to_dict()
    restored = DeletionFilter.from_dict(data)
    assert restored.date_ranges == filt.date_ranges
    assert restored.post_ids == filt.post_ids

    summary = filt.format_summary()
    assert "01.09.2024 — 30.09.2024" in summary
    assert "12, 15, 20-22" in summary
    assert "Итого: 1 период(ов) дат, 5 отдельных постов" in summary


def test_parse_errors() -> None:
    with pytest.raises(ValueError) as exc1:
        parse_deletion_rules("   ")
    assert "Пустые правила" in str(exc1.value)

    with pytest.raises(ValueError) as exc2:
        parse_deletion_rules("абракадабра")
    assert "Не удалось распознать" in str(exc2.value)

    with pytest.raises(ValueError) as exc3:
        parse_deletion_rules("посты 1-999999")
    assert "Слишком большой диапазон" in str(exc3.value)
