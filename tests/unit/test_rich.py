"""A screen's text and entities as rich-message html: the heading, the blocks, the lines."""

from aiogram.types import MessageEntity

from shop_bot.services.games.profile import days_word, joined, line
from shop_bot.services.rich import Parts, rich_body, rich_html


def _body(text: str, entities: list[MessageEntity] | None = None) -> Parts:
    return Parts(body=(text, entities or []))


def test_a_title_then_the_description_in_a_quote() -> None:
    text = "🎬 Видео\n\nа\nб\n\nв"
    bold = MessageEntity(type="bold", offset=12, length=1)  # «б»: the emoji counts as two
    html = rich_html(_body(text, [bold]), text)
    assert html == "<h3>🎬 Видео</h3><blockquote>а<br><b>б</b><br><br>в</blockquote>"


def test_a_sentence_is_not_a_title_and_a_long_one_is_quoted() -> None:
    text = "Есть вопрос или проблема? Напиши нашему менеджеру."
    assert rich_html(_body(text), text) == f"<blockquote>{text}</blockquote>"


def test_a_short_prompt_stays_plain_text() -> None:
    for text in ("Выбери раздел в меню внизу.", "⭐ Сколько звёзд пополнить?"):
        assert rich_html(_body(text), text) == f"<p>{text}</p>"


def test_the_bots_lines_are_blocks_and_its_notes_are_quotes() -> None:
    parts = Parts(
        ("👋 Привет", []), ("💬 Поддержка", []), ("⭐ 5\n🔑 1\n\nОкно откроется позже", [])
    )
    text = "👋 Привет\n\n💬 Поддержка\n\n⭐ 5\n🔑 1\n\nОкно откроется позже"
    html = rich_html(parts, text)
    assert html == (
        "<p>👋 Привет</p><h3>💬 Поддержка</h3><p>⭐ 5<br>🔑 1</p>"
        "<blockquote>Окно откроется позже</blockquote>"
    )


def test_a_line_with_a_colon_is_not_a_note() -> None:
    parts = Parts(tail=("Счёт: ⭐ 160.", []))
    assert rich_html(parts, "Счёт: ⭐ 160.") == "<p>Счёт: ⭐ 160.</p>"


def test_the_owners_formatting_and_custom_emoji_are_kept() -> None:
    emoji = MessageEntity(type="custom_emoji", offset=0, length=2, custom_emoji_id="77")
    text = "🍀 <Зона> & ко"
    html = rich_html(_body(text, [emoji]), text)
    assert html == '<h3><tg-emoji emoji-id="77">🍀</tg-emoji> &lt;Зона&gt; &amp; ко</h3>'


def test_a_text_changed_after_compose_goes_plain() -> None:
    assert rich_html(_body("🎬 Видео"), "🎬 Видео\n\n(обрезано)") is None
    assert rich_html(Parts(), "") is None


def test_values_are_bold_and_the_russian_word_is_plain() -> None:
    text, entities = line("⏳ До вывода {days} {word}", days=21, word=days_word(21))
    assert text == "⏳ До вывода 21 день"
    assert [(e.type, e.offset, e.length) for e in entities] == [("bold", 12, 2)]


def test_joined_lines_move_their_entities() -> None:
    text, entities = joined([line("⭐ Звёзды — {count}", count=5), line("{count}", count=7)], "\n")
    assert text == "⭐ Звёзды — 5\n7"
    assert [(e.offset, e.length) for e in entities] == [(11, 1), (13, 1)]


def test_days_word_follows_russian_plurals() -> None:
    assert [days_word(n) for n in (1, 2, 5, 11, 14, 21, 22, 25)] == [
        "день",
        "дня",
        "дней",
        "дней",
        "дней",
        "день",
        "дня",
        "дней",
    ]


def test_head_title_turns_greeting_into_heading_and_strips_nested_blockquotes() -> None:
    head = "🎉 Пантелей, тебе выпала скидка 50%!"
    body = "Действует 24 часа.\n\nПодробности."
    tail = "⏳ Скидка действует до 20.12 00:24 по Москве"
    parts = Parts(head=(head, []), body=(body, []), tail=(tail, []), head_title=True)
    html = rich_html(parts, f"{head}\n\n{body}\n\n{tail}")
    assert html == (
        f"<h3>{head}</h3>"
        "<blockquote>Действует 24 часа.<br><br>Подробности.</blockquote>"
        f"<p>{tail}</p>"
    )
    quoted = (
        "🎁 ХАЛЯВА В БОТЕ\n\nТеперь ты можешь забрать топовые видео из архива абсолютно бесплатно!"
    )
    bq = MessageEntity(type="blockquote", offset=0, length=len(quoted.encode("utf-16-le")) // 2)
    assert rich_body(quoted, [bq]) == (
        "<h3>🎁 ХАЛЯВА В БОТЕ</h3>"
        "<blockquote>Теперь ты можешь забрать топовые видео из архива абсолютно бесплатно!</blockquote>"
    )
