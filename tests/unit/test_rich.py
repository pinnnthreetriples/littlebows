"""A screen's text and entities as rich-message html: the heading, the blocks, the lines."""

from aiogram.types import MessageEntity

from shop_bot.services.entities import utf16_len
from shop_bot.services.games.profile import joined, line
from shop_bot.services.rich import Parts, rich_body, rich_html


def _body(text: str, entities: list[MessageEntity] | None = None) -> Parts:
    return Parts(body=(text, entities or []))


def _ent(kind: str, text: str, piece: str, **extra: object) -> MessageEntity:
    at = text.index(piece)
    return MessageEntity(type=kind, offset=utf16_len(text[:at]), length=utf16_len(piece), **extra)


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
    text, entities = line("Тебе осталось сыграть {count} {word}.", count=21, word="попытку")
    assert text == "Тебе осталось сыграть 21 попытку."
    assert [(e.type, e.offset, e.length) for e in entities] == [("bold", 22, 2)]


def test_joined_lines_move_their_entities() -> None:
    text, entities = joined([line("⭐ Звёзды — {count}", count=5), line("{count}", count=7)], "\n")
    assert text == "⭐ Звёзды — 5\n7"
    assert [(e.offset, e.length) for e in entities] == [(11, 1), (13, 1)]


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
    bq = MessageEntity(type="blockquote", offset=0, length=utf16_len(quoted))
    assert rich_html(_body(quoted, [bq]), quoted) == (
        "<h3>🎁 ХАЛЯВА В БОТЕ</h3>"
        "<blockquote>Теперь ты можешь забрать топовые видео из архива абсолютно бесплатно!</blockquote>"
    )


def test_broadcast_body_does_not_force_blockquote_under_title() -> None:
    text = (
        "🎁 ХАЛЯВА В БОТЕ\n\n"
        "Теперь ты можешь забрать топовые видео абсолютно бесплатно!\n\n"
        "Жми кнопку ниже 👇"
    )
    assert rich_body(text, []) == (
        "<h3>🎁 ХАЛЯВА В БОТЕ</h3>"
        "<p>Теперь ты можешь забрать топовые видео абсолютно бесплатно!</p>"
        "<p>Жми кнопку ниже 👇</p>"
    )
    sentence = "Есть вопрос или проблема? Напиши нашему менеджеру."
    assert rich_body(sentence, []) == f"<p>{sentence}</p>"
    assert rich_body("   \n\n  ", []) is None


def test_broadcast_body_preserves_manual_quotes_and_inline_formatting() -> None:
    text = (
        "🔥 Новая акция\n\n"
        "Обычный абзац с жирным.\n\n"
        "Важная цитата\nс курсивом\n\n"
        "Скрытая цитата\n\nВторой абзац скрытой\n\n"
        "Обычное завершение."
    )
    entities = [
        _ent("custom_emoji", text, "🔥", custom_emoji_id="99"),
        _ent("bold", text, "жирным"),
        _ent("blockquote", text, "Важная цитата\nс курсивом"),
        _ent("italic", text, "курсивом"),
        _ent("expandable_blockquote", text, "Скрытая цитата\n\nВторой абзац скрытой"),
    ]
    assert rich_body(text, entities) == (
        '<h3><tg-emoji emoji-id="99">🔥</tg-emoji> Новая акция</h3>'
        "<p>Обычный абзац с <b>жирным</b>.</p>"
        "<blockquote>Важная цитата<br>с <i>курсивом</i></blockquote>"
        "<blockquote expandable>Скрытая цитата<br><br>Второй абзац скрытой</blockquote>"
        "<p>Обычное завершение.</p>"
    )


def test_broadcast_body_handles_adjacent_quote_multiline_inline_and_pre() -> None:
    text = "🔥 Акция\n\nСтрока до\nЦитата рядом\nСтрока после"
    entities = [_ent("blockquote", text, "Цитата рядом")]
    assert rich_body(text, entities) == (
        "<h3>🔥 Акция</h3><p>Строка до</p><blockquote>Цитата рядом</blockquote><p>Строка после</p>"
    )
    spanned = "Абзац первый.\n\nАбзац второй."
    assert rich_body(spanned, [_ent("bold", spanned, spanned)]) == (
        "<p><b>Абзац первый.</b></p><p><b>Абзац второй.</b></p>"
    )
    whole_quoted = "🎁 ХАЛЯВА В БОТЕ\n\nВсё сообщение в цитате."
    assert rich_body(whole_quoted, [_ent("blockquote", whole_quoted, whole_quoted)]) == (
        "<blockquote>🎁 ХАЛЯВА В БОТЕ<br><br>Всё сообщение в цитате.</blockquote>"
    )
    code_msg = "Код\n\nx < 1\ny > 0"
    assert rich_body(code_msg, [_ent("pre", code_msg, "x < 1\ny > 0", language="python")]) == (
        '<h3>Код</h3><pre><code class="language-python">x &lt; 1\ny &gt; 0</code></pre>'
    )
    assert rich_body("x < 1", [_ent("pre", "x < 1", "x < 1")]) == "<pre>x &lt; 1</pre>"
