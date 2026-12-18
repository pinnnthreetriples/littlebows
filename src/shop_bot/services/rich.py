"""A screen as a Telegram rich message (sendRichMessage, Bot API 10.1+), built from the very text
and entities of its plain message, so the owner's text stays editable as on any screen.

compose() keeps the three parts of a screen apart (`Parts`): the bot's lines above the owner's text
(`head`), the owner's text (`body`) and the bot's lines under it (`tail`). They become blocks:
- the body's first paragraph, when it reads as a title (one short line that is not a sentence),
  is the heading; the rest of the body is one quote;
- every paragraph of the head and of the tail is a block of lines, those of the tail with a rule
  between them.
Rich is used only while these blocks still read as the screen's text: a screen whose text was
changed after compose() (or cut to fit) goes out plain, as does one Telegram refuses."""

from dataclasses import dataclass, field

from aiogram.types import InputRichMessage, MessageEntity
from aiogram.utils.text_decorations import html_decoration

Piece = tuple[str, list[MessageEntity]]
TITLE_MAX = 48  # a longer first line is a sentence of the description, not a title
SENTENCE_ENDS = (".", "!", "?", ":", "…", ";", ",")


@dataclass(frozen=True)
class Parts:
    head: Piece = ("", [])
    body: Piece = ("", [])
    tail: Piece = ("", [])


@dataclass(frozen=True)
class Block:
    kind: str  # "title", "quote" or "lines"
    text: str  # as in the plain message
    html: str
    ruled: bool = field(default=False)  # a rule above it (between the tail's paragraphs)


def _paragraphs(piece: Piece) -> list[tuple[str, str]]:
    """(text, html) of each paragraph; entities never hold a paragraph break of their own."""
    text, entities = piece
    if not text.strip():
        return []
    texts = text.split("\n\n")
    htmls = html_decoration.unparse(text, entities).split("\n\n")
    return [(t, h) for t, h in zip(texts, htmls, strict=True) if t.strip()]


def is_title(text: str) -> bool:
    line = text.strip()
    return "\n" not in line and len(line) <= TITLE_MAX and not line.endswith(SENTENCE_ENDS)


def blocks(parts: Parts) -> list[Block]:
    found = [Block("lines", t, h) for t, h in _paragraphs(parts.head)]
    body = _paragraphs(parts.body)
    if body and is_title(body[0][0]):
        found.append(Block("title", *body.pop(0)))
    if body:
        text = "\n\n".join(t for t, _ in body)
        found.append(Block("quote", text, "\n\n".join(h for _, h in body)))
    tail = _paragraphs(parts.tail)
    found += [Block("lines", t, h, ruled=i > 0) for i, (t, h) in enumerate(tail)]
    return found


def _html(block: Block) -> str:
    inner = block.html.replace("\n", "<br>")
    tag = {"title": "h3", "quote": "blockquote", "lines": "p"}[block.kind]
    return f"{'<hr/>' if block.ruled else ''}<{tag}>{inner}</{tag}>"


def rich_html(parts: Parts, text: str) -> str | None:
    """The rich markup of a screen whose plain `text` the parts make; None when they no longer
    do (the text was changed after compose) or there is nothing to show."""
    found = blocks(parts)
    if not found or "\n\n".join(b.text for b in found) != text:
        return None
    return "".join(_html(b) for b in found)


def rich_message(html: str) -> InputRichMessage:
    return InputRichMessage(html=html)
