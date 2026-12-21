"""A screen as a Telegram rich message (sendRichMessage, Bot API 10.1+), built from the very text
and entities of its plain message, so the owner's text stays editable as on any screen.

compose() keeps the three parts of a screen apart (`Parts`): the bot's lines above the owner's text
(`head`), the owner's text (`body`) and the bot's lines under it (`tail`). They become blocks:
- the body's first paragraph, when it reads as a title (one short line that is not a sentence),
  is the heading; the rest of the body is one quote, the description, unless it is only a short
  prompt («Выбери тариф:»), which stays plain text;
- every paragraph of the head and of the tail is a block of lines, except a note: one line that
  starts with a letter and has no «:» («У тебя пока нет личного архива…»), which is a quote.
Rich is used only while these blocks still read as the screen's text: a screen whose text was
changed after compose() (or cut to fit) goes out plain, as does one Telegram refuses."""

from dataclasses import dataclass

from aiogram.types import InputRichMessage, MessageEntity
from aiogram.utils.text_decorations import html_decoration

Piece = tuple[str, list[MessageEntity]]
TITLE_MAX = 48  # a longer first line is a sentence of the description, not a title
PROMPT_MAX = 32  # a body of one line this short asks for a choice; it is no description to quote
SENTENCE_ENDS = (".", "!", "?", ":", "…", ";", ",")


BLOCKQUOTE_TYPES = frozenset({"blockquote", "expandable_blockquote"})


@dataclass(frozen=True)
class Parts:
    head: Piece = ("", [])
    body: Piece = ("", [])
    tail: Piece = ("", [])
    head_title: bool = False


@dataclass(frozen=True)
class Block:
    kind: str  # "title", "quote" or "lines"
    text: str  # as in the plain message
    html: str


def _paragraphs(piece: Piece, *, strip_quotes: bool = False) -> list[tuple[str, str]]:
    """(text, html) of each paragraph; entities never hold a paragraph break of their own."""
    text, entities = piece
    if not text.strip():
        return []
    if strip_quotes:
        entities = [e for e in entities if e.type not in BLOCKQUOTE_TYPES]
    texts = text.split("\n\n")
    htmls = html_decoration.unparse(text, entities).split("\n\n")
    return [(t, h) for t, h in zip(texts, htmls, strict=True) if t.strip()]


def is_title(text: str) -> bool:
    line = text.strip()
    return "\n" not in line and len(line) <= TITLE_MAX and not line.endswith(SENTENCE_ENDS)


def is_note(text: str) -> bool:
    line = text.strip()
    return "\n" not in line and line[:1].isalpha() and ":" not in line


def _bots(paragraphs: list[tuple[str, str]]) -> list[Block]:
    return [Block("quote" if is_note(t) else "lines", t, h) for t, h in paragraphs]


def blocks(parts: Parts) -> list[Block]:
    head = _paragraphs(parts.head)
    found: list[Block] = []
    if parts.head_title and head and "\n" not in head[0][0]:
        found.append(Block("title", *head.pop(0)))
    found.extend(_bots(head))
    body = _paragraphs(parts.body, strip_quotes=True)
    if body and is_title(body[0][0]):
        found.append(Block("title", *body.pop(0)))
    if body:
        text = "\n\n".join(t for t, _ in body)
        prompt = "\n" not in text and len(text.strip()) <= PROMPT_MAX
        found.append(Block("lines" if prompt else "quote", text, "\n\n".join(h for _, h in body)))
    return found + _bots(_paragraphs(parts.tail))


def _html(block: Block) -> str:
    inner = block.html.replace("\n", "<br>")
    tag = {"title": "h3", "quote": "blockquote", "lines": "p"}[block.kind]
    return f"<{tag}>{inner}</{tag}>"


def rich_html(parts: Parts, text: str) -> str | None:
    """The rich markup of a screen whose plain `text` the parts make; None when they no longer
    do (the text was changed after compose) or there is nothing to show."""
    found = blocks(parts)
    if not found or "\n\n".join(b.text for b in found) != text:
        return None
    return "".join(_html(b) for b in found)


def rich_body(text: str, entities: list[MessageEntity]) -> str | None:
    """Rich markup for a standalone text message (e.g. a repeating broadcast)."""
    return rich_html(Parts(body=(text, entities)), text)


def rich_message(html: str) -> InputRichMessage:
    return InputRichMessage(html=html)
