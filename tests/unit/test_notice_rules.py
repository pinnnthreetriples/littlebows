from datetime import timedelta

import pytest

from shop_bot.services.entities import utf16_len
from shop_bot.services.errors import Notice
from shop_bot.services.notices.rules import parse_delay, show_delay, time_left
from shop_bot.services.notices.view import fill, join


@pytest.mark.parametrize(
    ("raw", "minutes"),
    [("30", 30), ("40м", 40), ("2ч", 120), ("1д 12ч", 2160), ("1 нед", 10080), ("3d", 4320)],
)
def test_delay_is_typed_the_way_people_write_it(raw: str, minutes: int) -> None:
    assert parse_delay(raw) == minutes


@pytest.mark.parametrize("raw", ["", "сто", "5 лет", "0", "400д"])
def test_odd_delays_are_refused(raw: str) -> None:
    with pytest.raises(Notice):
        parse_delay(raw)


def test_delay_and_timer_read_like_text() -> None:
    assert show_delay(30) == "30 мин"
    assert show_delay(7 * 24 * 60 + 90) == "7 д 1 ч 30 мин"
    assert time_left(timedelta(hours=24)) == "24 ч 00 мин"
    assert time_left(timedelta(minutes=4, seconds=1)) == "5 мин"
    assert time_left(timedelta(seconds=-3)) == "1 мин"


def test_code_is_monospace_even_after_emoji() -> None:
    text, entities = join([fill("🎟 Код: {code}", "NEW7K2", "1 ч"), fill("⏳ {time}", "x", "1 ч")])
    assert text == "🎟 Код: NEW7K2\n⏳ 1 ч"
    (code,) = entities
    assert code.type == "code" and code.offset == utf16_len("🎟 Код: ") and code.length == 6
    assert fill("без кода", "X", "") == ("без кода", [])
