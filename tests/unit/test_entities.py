"""A buyer's name in a greeting: bold italic, counted in UTF-16 as Telegram counts."""

from shop_bot.services.entities import name_marks


def test_the_name_gets_bold_and_italic_in_utf16() -> None:
    marks = name_marks("🎉 Анон с сайта, видео твоё!", "Анон с сайта")
    assert [(e.type, e.offset, e.length) for e in marks] == [("bold", 3, 12), ("italic", 3, 12)]


def test_no_name_or_a_name_not_in_the_text_marks_nothing() -> None:
    assert name_marks("🎉 Видео твоё!", "") == []
    assert name_marks("🎉 Видео твоё!", "Тест") == []
