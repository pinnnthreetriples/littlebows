from aiogram.types import MessageEntity

from shop_bot.services.entities import utf16_len
from shop_bot.services.stock_fields import (
    check_lines,
    mismatch_note,
    parse_template,
    rejected_report,
    render_unit,
    render_units,
    split_unit,
)


def _emoji(offset: int, emoji_id: str) -> MessageEntity:
    return MessageEntity(type="custom_emoji", offset=offset, length=2, custom_emoji_id=emoji_id)


def _emoji_dict(offset: int, emoji_id: str) -> dict:
    return {"type": "custom_emoji", "offset": offset, "length": 2, "custom_emoji_id": emoji_id}


def _field(name: str, *entities: dict) -> dict:
    return {"name": name, "entities": list(entities)}


def test_parse_template_rebases_astral_emoji_to_each_line() -> None:
    text = "🆔 Телефон\n\n🔑 Логин  \n👤 ФИО"
    entities = [_emoji(0, "1"), _emoji(12, "2"), _emoji(23, "3")]
    assert parse_template(text, entities) == [
        _field("🆔 Телефон", _emoji_dict(0, "1")),
        _field("🔑 Логин", _emoji_dict(0, "2")),
        _field("👤 ФИО", _emoji_dict(0, "3")),
    ]


def test_parse_template_keeps_leading_space_and_drops_other_entities() -> None:
    bold = MessageEntity(type="bold", offset=1, length=3)
    fields = parse_template(" 🆔 Телефон", [_emoji(1, "1"), bold])
    assert fields == [_field(" 🆔 Телефон", _emoji_dict(1, "1"))]


def test_parse_template_without_text_is_empty() -> None:
    assert parse_template(" \n\n", []) == []


def test_split_unit_needs_exactly_as_many_parts_as_fields() -> None:
    fields = [_field("Телефон"), _field("Логин")]
    assert split_unit("+7900:login", fields) == ["+7900", "login"]
    assert split_unit("+7900", fields) is None
    assert split_unit("a:b:c", fields) is None


def test_render_unit_labels_keep_emoji_and_values_are_code() -> None:
    fields = [_field("🆔 Телефон", _emoji_dict(0, "1")), _field("🔑 Логин", _emoji_dict(0, "2"))]
    text, entities = render_unit(1, fields, "+7900:login")
    assert text == "Товар 1\n🆔 Телефон: +7900\n🔑 Логин: login"
    emoji = [e for e in entities if e.type == "custom_emoji"]
    code = [e for e in entities if e.type == "code"]
    assert [(e.custom_emoji_id, e.offset, e.length) for e in emoji] == [
        ("1", utf16_len("Товар 1\n"), 2),
        ("2", utf16_len("Товар 1\n🆔 Телефон: +7900\n"), 2),
    ]
    assert [(e.offset, e.length) for e in code] == [
        (utf16_len("Товар 1\n🆔 Телефон: "), 5),
        (utf16_len("Товар 1\n🆔 Телефон: +7900\n🔑 Логин: "), 5),
    ]


def test_render_unit_value_with_astral_char_is_measured_in_utf16() -> None:
    _, entities = render_unit(1, [_field("Имя")], "😀ab")
    assert [(e.type, e.offset, e.length) for e in entities] == [
        ("code", utf16_len("Товар 1\nИмя: "), 4)
    ]


def test_render_unit_mismatch_and_no_template_show_raw_content() -> None:
    for fields in ([_field("Телефон"), _field("Логин")], []):
        text, entities = render_unit(3, fields, "just-a-key")
        assert text == "Товар 3\njust-a-key"
        assert [(e.type, e.offset, e.length) for e in entities] == [("code", 8, 10)]


def test_render_units_are_numbered_and_separated_by_blank_line() -> None:
    fields = [_field("A"), _field("B")]
    text, entities = render_units(fields, ["1:2", "3:4"])
    assert text == "Товар 1\nA: 1\nB: 2\n\nТовар 2\nA: 3\nB: 4"
    assert [(text[e.offset], e.length) for e in entities] == [
        ("1", 1),
        ("2", 1),
        ("3", 1),
        ("4", 1),
    ]


def test_check_lines_reports_upload_line_numbers() -> None:
    fields = [_field("A"), _field("B")]
    numbered = [(1, "a:b"), (3, "bad"), (4, "c:d")]
    assert check_lines(numbered, fields) == (["a:b", "c:d"], [3])
    assert check_lines(numbered, []) == (["a:b", "bad", "c:d"], [])


def test_rejected_report_lists_ten_then_the_rest() -> None:
    assert rejected_report([], 2) == ""
    assert rejected_report([2], 3) == "Не добавлены строки, где частей через «:» не 3: №2."
    report = rejected_report(list(range(1, 14)), 2)
    assert report.endswith("№10 и ещё 3.") and "№11" not in report


PRODUCTION_EMOJI = "📞🔒🛡🗓🤡"
PRODUCTION_TEXT = '"📞" "🔒"🛡""🗓""🤡"'


def _entities_for(text: str, emoji: str) -> list[MessageEntity]:
    """A custom_emoji entity on every character of `emoji` found in `text`."""
    return [
        _emoji(utf16_len(text[:index]), str(number))
        for number, index in enumerate((i for i, c in enumerate(text) if c in emoji), 1)
    ]


def test_parse_template_one_line_of_emoji_makes_a_field_each() -> None:
    entities = _entities_for(PRODUCTION_TEXT, PRODUCTION_EMOJI)
    fields = parse_template(PRODUCTION_TEXT, entities)
    assert [f["name"] for f in fields] == list(PRODUCTION_EMOJI)
    assert [f["entities"] for f in fields] == [
        [_emoji_dict(0, str(number))] for number in range(1, 6)
    ]


def test_parse_template_single_emoji_line_stays_one_field() -> None:
    assert parse_template("📞 Телефон", [_emoji(0, "1")]) == [
        _field("📞 Телефон", _emoji_dict(0, "1"))
    ]


def test_parse_template_two_emoji_on_separate_lines_are_named_fields() -> None:
    text = "📞 Телефон\n🔒 Пароль"
    fields = parse_template(text, [_emoji(0, "1"), _emoji(11, "2")])
    assert [f["name"] for f in fields] == ["📞 Телефон", "🔒 Пароль"]


def test_render_unit_emoji_only_fields_have_no_colon() -> None:
    fields = [_field("📞", _emoji_dict(0, "1")), _field("🔒", _emoji_dict(0, "2"))]
    text, entities = render_unit(1, fields, "+7900:pass")
    assert text == "Товар 1\n📞 +7900\n🔒 pass"
    assert [(e.type, e.offset, e.length) for e in entities] == [
        ("custom_emoji", utf16_len("Товар 1\n"), 2),
        ("code", utf16_len("Товар 1\n📞 "), 5),
        ("custom_emoji", utf16_len("Товар 1\n📞 +7900\n"), 2),
        ("code", utf16_len("Товар 1\n📞 +7900\n🔒 "), 4),
    ]


def test_render_unit_mixed_fields_keep_colon_only_for_named() -> None:
    fields = [_field("📞", _emoji_dict(0, "1")), _field("🔒 Пароль", _emoji_dict(0, "2"))]
    text, _ = render_unit(1, fields, "a:b")
    assert text == "Товар 1\n📞 a\n🔒 Пароль: b"


def test_mismatch_note_counts_unsold_lines_that_do_not_fit() -> None:
    fields = [_field("A"), _field("B")]
    assert mismatch_note(fields, ["a:b"]) == "Шаблон сохранён, полей: 2."
    assert mismatch_note(fields, []) == "Шаблон сохранён, полей: 2."
    note = mismatch_note(fields, ["a:b", "c", "d:e:f"])
    assert "Не подходят под шаблон 2 из 3 строк на складе" in note


def test_render_units_can_start_from_another_number() -> None:
    text, _ = render_units([], ["a", "b"], start=6)
    assert text.startswith("Товар 6\na") and "\n\nТовар 7\nb" in text
