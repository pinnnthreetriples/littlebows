from datetime import timedelta

import pytest
from aiogram.types import MessageEntity

from shop_bot.services.entities import utf16_len
from shop_bot.services.errors import Notice
from shop_bot.services.notices.rules import parse_delay, show_delay
from shop_bot.services.notices.view import clock, fill, fill_discount, join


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
    assert clock(timedelta(hours=24), seconds=True) == "24:00:00"
    assert clock(timedelta(hours=23, minutes=59, seconds=58, milliseconds=1), True) == "23:59:59"
    assert clock(timedelta(minutes=4, seconds=1), seconds=False) == "00:05:00"
    assert clock(timedelta(seconds=-3), seconds=True) == "00:00:01"


def test_code_is_monospace_even_after_emoji() -> None:
    text, entities = join([fill("🎟 Код: {code}", "NEW7K2", "1 ч"), fill("⏳ {time}", "x", "1 ч")])
    assert text == "🎟 Код: NEW7K2\n⏳ 1 ч"
    (code,) = entities
    assert code.type == "code" and code.offset == utf16_len("🎟 Код: ") and code.length == 6
    assert fill("без кода", "X", "") == ("без кода", [])


def test_line_keeps_its_premium_emoji_around_the_code() -> None:
    star = MessageEntity(type="custom_emoji", offset=0, length=2, custom_emoji_id="5409")
    bold = MessageEntity(type="bold", offset=utf16_len("⭐ Код: {code} "), length=4)
    text, entities = fill("⭐ Код: {code} тест", "NEW7K2QXP", "", [star, bold])
    assert text == "⭐ Код: NEW7K2QXP тест"
    moved_star, moved_bold, code = entities
    assert moved_star == star
    assert text.encode("utf-16-le")[moved_bold.offset * 2 :].decode("utf-16-le") == "тест"
    assert code.type == "code" and code.length == 9


def test_discount_in_the_text_is_the_size_of_the_code() -> None:
    bold = MessageEntity(type="bold", offset=utf16_len("🎁 Скидка {discount} на "), length=6)
    text, (moved,) = fill_discount("🎁 Скидка {discount} на первую", "20%", [bold])
    assert text == "🎁 Скидка 20% на первую"
    assert text.encode("utf-16-le")[moved.offset * 2 :].decode("utf-16-le") == "первую"
    assert fill_discount("Скидка {discount}", "$5", []) == ("Скидка $5", [])
    assert fill_discount("без скидки", "20%", []) == ("без скидки", [])
