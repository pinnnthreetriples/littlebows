from aiogram.types import MessageEntity

from shop_bot.services.entities import (
    dump_entities,
    first_custom_emoji_id,
    load_entities,
    prepend_plain,
    utf16_len,
)
from shop_bot.services.limits import CAPTION_LIMIT, button_problem, fit_caption, text_problem
from shop_bot.services.pagination import paginate, wrap_index


def test_custom_emoji_survive_round_trip() -> None:
    entities = [MessageEntity(type="custom_emoji", offset=0, length=2, custom_emoji_id="777")]
    restored = load_entities(dump_entities(entities))
    assert restored == entities
    assert first_custom_emoji_id(restored) == "777"


def test_prepend_shifts_entities_by_utf16_length() -> None:
    entities = [MessageEntity(type="bold", offset=0, length=4)]
    text, moved = prepend_plain("🔴 Нет", "Тест", entities)
    assert text == "🔴 Нет\n\nТест"
    assert moved[0].offset == utf16_len("🔴 Нет\n\n")


def test_caption_limit_is_reported_and_enforced() -> None:
    long_text = "а" * (CAPTION_LIMIT + 5)
    problem = text_problem(long_text, with_photo=True)
    assert problem is not None and "Сократите на 5" in problem
    assert text_problem(long_text, with_photo=False) is None
    assert utf16_len(fit_caption(long_text, with_photo=True)) == CAPTION_LIMIT


def test_button_text_validation() -> None:
    assert button_problem("  ") is not None
    assert button_problem("x" * 65) is not None
    assert button_problem("Каталог") is None


def test_paginate_clamps_page() -> None:
    page = paginate(list(range(12)), 9, 5)
    assert (page.number, page.total, page.items) == (3, 3, [10, 11])
    assert wrap_index(-1, 15) == 14
