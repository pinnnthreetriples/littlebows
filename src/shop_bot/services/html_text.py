"""Bot texts written in HTML, turned into text + entities for screens (which never use parse_mode)."""

from typing import Any

from aiogram.types import MessageEntity
from telethon import types
from telethon.extensions import html

_KINDS: dict[type, str] = {
    types.MessageEntityBold: "bold",
    types.MessageEntityItalic: "italic",
    types.MessageEntityUnderline: "underline",
    types.MessageEntityStrike: "strikethrough",
    types.MessageEntityCode: "code",
    types.MessageEntityPre: "pre",
    types.MessageEntityTextUrl: "text_link",
    types.MessageEntityBlockquote: "blockquote",
    types.MessageEntityCustomEmoji: "custom_emoji",
    types.MessageEntitySpoiler: "spoiler",
}


def _entity(raw: Any) -> MessageEntity | None:
    kind = _KINDS.get(type(raw))
    if kind is None:
        return None
    extra: dict[str, Any] = {}
    if kind == "text_link":
        extra["url"] = raw.url
    elif kind == "pre" and getattr(raw, "language", ""):
        extra["language"] = raw.language
    elif kind == "custom_emoji":
        extra["custom_emoji_id"] = str(raw.document_id)
    return MessageEntity(type=kind, offset=raw.offset, length=raw.length, **extra)


def from_html(text: str) -> tuple[str, list[MessageEntity]]:
    """Telethon's parser already counts offsets in UTF-16, as the Bot API wants."""
    plain, raw = html.parse(text)
    return plain, [e for e in map(_entity, raw) if e is not None]
