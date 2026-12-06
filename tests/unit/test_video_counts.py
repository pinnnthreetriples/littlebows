"""services/video_counts.py: the owner's numbers go into the screen text, unset ones take their
line away, and the formatting of the text stays on its words."""

from aiogram.types import MessageEntity

from shop_bot.services.entities import utf16_len
from shop_bot.services.video_counts import fill, shown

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
