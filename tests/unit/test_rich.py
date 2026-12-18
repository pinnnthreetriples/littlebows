"""A screen's text and entities as rich-message html: the heading, the blocks, the lines."""

from aiogram.types import MessageEntity

from shop_bot.services.games.profile import days_word, joined, line
from shop_bot.services.rich import rich_html


def test_the_first_paragraph_is_the_heading_and_the_rest_are_blocks() -> None:
    text = "🍀 Зона\n\nа\nб\n\nв"
    bold = MessageEntity(type="bold", offset=11, length=1)  # «б»: the emoji counts as two
    assert rich_html(text, [bold]) == "<h3>🍀 Зона</h3><p>а<br><b>б</b></p><hr/><p>в</p>"


def test_the_owners_formatting_and_custom_emoji_are_kept() -> None:
    emoji = MessageEntity(type="custom_emoji", offset=0, length=2, custom_emoji_id="77")
    html = rich_html("🍀 <Зона> & ко", [emoji])
    assert html == '<h3><tg-emoji emoji-id="77">🍀</tg-emoji> &lt;Зона&gt; &amp; ко</h3>'


def test_a_screen_with_only_a_title_has_no_blocks() -> None:
    assert rich_html("Заголовок", []) == "<h3>Заголовок</h3>"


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
