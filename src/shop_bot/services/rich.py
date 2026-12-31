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
BLOCK_ENTITY_TYPES = BLOCKQUOTE_TYPES | {"pre"}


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


def _decode_utf16(raw: bytes, start: int, end: int) -> str:
    return raw[start * 2 : end * 2].decode("utf-16-le")


def _slice_entities(entities: list[MessageEntity], start: int, end: int) -> list[MessageEntity]:
    out: list[MessageEntity] = []
    for entity in entities:
        lo, hi = max(entity.offset, start), min(entity.offset + entity.length, end)
        if hi > lo:
            out.append(entity.model_copy(update={"offset": lo - start, "length": hi - lo}))
    return out


def _trim_newlines(raw: bytes, start: int, end: int) -> tuple[str, int, int]:
    text = _decode_utf16(raw, start, end)
    lead = len(text) - len(text.lstrip("\n"))
    trail = len(text) - len(text.rstrip("\n"))
    new_start = start + lead
    new_end = max(new_start, end - trail)
    return _decode_utf16(raw, new_start, new_end), new_start, new_end


def _render_block_entity(
    raw: bytes, entity: MessageEntity, start: int, end: int, inline: list[MessageEntity]
) -> str | None:
    text, trimmed_start, trimmed_end = _trim_newlines(raw, start, end)
    if not text.strip():
        return None
    if entity.type == "pre":
        escaped = html_decoration.quote(text)
        if entity.language:
            return html_decoration.pre_language(escaped, entity.language)
        return html_decoration.pre(escaped)
    inner = html_decoration.unparse(
        text, _slice_entities(inline, trimmed_start, trimmed_end)
    ).replace("\n", "<br>")
    if entity.type == "expandable_blockquote":
        return f"<blockquote expandable>{inner}</blockquote>"
    return f"<blockquote>{inner}</blockquote>"


def _render_plain_segment(
    raw: bytes, start: int, end: int, inline: list[MessageEntity], *, allow_title: bool
) -> list[str]:
    out: list[str] = []
    pos = start
    for part in _decode_utf16(raw, start, end).split("\n\n"):
        part_len = len(part.encode("utf-16-le")) // 2
        part_start, part_end = pos, pos + part_len
        pos = part_end + 2  # "\n\n" is two UTF-16 code units
        chunk, trimmed_start, trimmed_end = _trim_newlines(raw, part_start, part_end)
        if not chunk.strip():
            continue
        inner = html_decoration.unparse(
            chunk, _slice_entities(inline, trimmed_start, trimmed_end)
        ).replace("\n", "<br>")
        tag = "h3" if allow_title and not out and is_title(chunk) else "p"
        out.append(f"<{tag}>{inner}</{tag}>")
    return out


def rich_body(text: str, entities: list[MessageEntity]) -> str | None:
    """Rich markup for a standalone broadcast message: keeps the admin's Telegram formatting
    (manual blockquotes, expandable blockquotes, preformatted blocks and inline styles) without
    wrapping the rest of the body in a forced blockquote."""
    if not text.strip():
        return None
    raw = text.encode("utf-16-le")
    total = len(raw) // 2
    inline = [e for e in entities if e.type not in BLOCK_ENTITY_TYPES]
    block_entities = sorted(
        (e for e in entities if e.type in BLOCK_ENTITY_TYPES),
        key=lambda e: (e.offset, -e.length),
    )
    rendered: list[str] = []
    cursor = 0
    for entity in block_entities:
        start = max(cursor, min(entity.offset, total))
        end = max(start, min(entity.offset + entity.length, total))
        if end <= start:
            continue
        if start > cursor:
            rendered.extend(
                _render_plain_segment(raw, cursor, start, inline, allow_title=not rendered)
            )
        block_html = _render_block_entity(raw, entity, start, end, inline)
        if block_html is not None:
            rendered.append(block_html)
        cursor = end
    if cursor < total:
        rendered.extend(_render_plain_segment(raw, cursor, total, inline, allow_title=not rendered))
    return "".join(rendered) or None


def rich_message(html: str) -> InputRichMessage:
    return InputRichMessage(html=html)
