"""Telegram text + entities to Discord markdown."""

import re
from dataclasses import dataclass

from aiogram.types import MessageEntity

_SPECIAL = re.compile(r"([\\*_~|`>])")
_INLINE = {
    "bold": "**",
    "italic": "*",
    "underline": "__",
    "strikethrough": "~~",
    "spoiler": "||",
    "code": "`",
}
_QUOTES = ("blockquote", "expandable_blockquote")
_RAW = ("code", "pre", "url", "email", "phone_number")


@dataclass(frozen=True)
class _Span:
    start: int
    end: int
    kind: str
    url: str | None
    language: str | None


def _escape(text: str) -> str:
    return _SPECIAL.sub(r"\\\1", text)


def _spans(text: str, entities: list[MessageEntity]) -> list[_Span]:
    """Entities as spans over code points (Telegram counts UTF-16 units)."""
    starts: dict[int, int] = {}
    unit = 0
    for index, char in enumerate(text):
        starts[unit] = index
        unit += 2 if ord(char) > 0xFFFF else 1
    starts[unit] = len(text)
    spans = []
    for entity in entities:
        start = starts.get(entity.offset)
        end = starts.get(entity.offset + entity.length)
        if start is None or end is None or end <= start:
            continue  # a boundary inside a surrogate pair: not a real range
        spans.append(_Span(start, end, entity.type, entity.url, entity.language))
    return sorted(spans, key=lambda s: (s.start, -s.end))


def _wrap(span: _Span, inner: str) -> str:
    if span.kind == "pre":
        return f"```{span.language or ''}\n{inner.strip(chr(10))}\n```"
    if span.kind in _QUOTES:
        return "\n".join(f"> {line}" for line in inner.split("\n"))
    if span.kind == "text_link" and span.url:
        return f"[{inner}]({span.url})"
    mark = _INLINE.get(span.kind)
    body = inner.strip()
    if mark is None or not body:
        return inner
    lead = inner[: len(inner) - len(inner.lstrip())]
    tail = inner[len(inner.rstrip()) :]
    return f"{lead}{mark}{body}{mark}{tail}"


def _render(text: str, lo: int, hi: int, spans: list[_Span]) -> str:
    """Render text[lo:hi]; a span that crosses its parent's end is clipped to it."""
    out: list[str] = []
    pos, i = lo, 0
    while i < len(spans):
        span = spans[i]
        i += 1
        start, end = max(span.start, pos), min(span.end, hi)
        if end <= start:
            continue
        out.append(_escape(text[pos:start]))
        children = []
        while i < len(spans) and spans[i].start < end:
            children.append(spans[i])
            i += 1
        if span.kind in _RAW:
            inner = text[start:end]
        else:
            inner = _render(text, start, end, children)
        so_far = "".join(out)
        if span.kind in _QUOTES and so_far and not so_far.endswith("\n"):
            out.append("\n")
        out.append(_wrap(span, inner))
        pos = end
    out.append(_escape(text[pos:hi]))
    return "".join(out)


def to_markdown(text: str, entities: list[MessageEntity]) -> str:
    """Discord markdown for a Telegram text. Overlapping entities are clipped to the one that
    opened first; custom emoji, mentions and hashtags stay plain text."""
    return _render(text, 0, len(text), _spans(text, entities))


def fit(text: str, limit: int = 2000) -> str:
    """Cut text to `limit` characters, ending with an ellipsis. Plain truncation: only an
    unclosed code fence is closed again; other marker pairs may be left open."""
    if len(text) <= limit:
        return text
    cut = text[: limit - 1] + "…"
    if cut.count("```") % 2:
        cut = text[: limit - 5] + "…\n```"
    return cut
