"""A screen as a Telegram rich message (sendRichMessage, Bot API 10.1+), built from the same text
and entities its plain message has, so the owner's text stays editable as on any screen.

The first paragraph (the screen's own text, a title) is the heading; the paragraphs after it are
blocks with a line between them. A paragraph's lines stay lines. When Telegram refuses the markup,
the plain message goes out instead (services/messages.py)."""

from aiogram.types import InputRichMessage, MessageEntity
from aiogram.utils.text_decorations import html_decoration


def _lines(html: str) -> str:
    return html.replace("\n", "<br>")


def rich_html(text: str, entities: list[MessageEntity]) -> str:
    head, *blocks = html_decoration.unparse(text, entities).split("\n\n")
    body = "<hr/>".join(f"<p>{_lines(block)}</p>" for block in blocks if block.strip())
    return f"<h3>{_lines(head)}</h3>{body}"


def rich_message(text: str, entities: list[MessageEntity]) -> InputRichMessage:
    return InputRichMessage(html=rich_html(text, entities), skip_entity_detection=True)
