from __future__ import annotations

import copy
import struct
from collections.abc import Iterable
from typing import Any

from telethon import TelegramClient, functions, types
from telethon.errors import RPCError
from telethon.tl.custom import Button

from shop_bot.services.copier.config import (
    ALLOWED_ENTITIES,
    CUSTOM_EMOJI,
    SAFE_DOCUMENT_ATTRIBUTES,
)


def is_noise(message: Any) -> bool:
    if getattr(message, "action", None) is not None:
        return True
    return not message.message and message.media is None


def is_allowed(kind: str, media_filter: str) -> bool:
    if media_filter == "text":
        return kind == "text"
    if media_filter == "photo":
        return kind in {"text", "photo"}
    return True


def document_kind(doc: Any) -> str:
    attrs = doc.attributes or []
    if any(isinstance(a, types.DocumentAttributeSticker) for a in attrs):
        return "sticker"
    if (
        any(isinstance(a, types.DocumentAttributeAnimated) for a in attrs)
        or (doc.mime_type or "") == "image/gif"
    ):
        return "gif"
    for attr in attrs:
        if isinstance(attr, types.DocumentAttributeVideo):
            return "video_note" if getattr(attr, "round_message", False) else "video"
        if isinstance(attr, types.DocumentAttributeAudio):
            return "voice" if getattr(attr, "voice", False) else "audio"
    return "document"


def media_kind(media: Any) -> str:
    if isinstance(media, types.MessageMediaPhoto):
        return "photo"
    if isinstance(media, types.MessageMediaPoll):
        poll = getattr(media, "poll", None)
        return "unsupported" if poll and getattr(poll, "quiz", False) else "poll"
    if isinstance(media, (types.MessageMediaGeo, types.MessageMediaGeoLive)):
        return "location"
    if isinstance(media, types.MessageMediaVenue):
        return "venue"
    if isinstance(media, types.MessageMediaContact):
        return "contact"
    if isinstance(media, types.MessageMediaDocument) and media.document is not None:
        return document_kind(media.document)
    return "unsupported"


def message_kind(message: Any) -> str:
    media = message.media
    if media is None or isinstance(media, types.MessageMediaWebPage):
        return "text"
    return media_kind(media)


def is_too_large(message: Any, max_file_mb: float) -> bool:
    size = getattr(getattr(message, "file", None), "size", None)
    if not size:
        document = getattr(message, "document", None)
        size = getattr(document, "size", None) if document else None
    return bool(size and size > max_file_mb * 1024 * 1024)


def sanitize_attributes(document: Any) -> list[Any]:
    result: list[Any] = []
    for attr in document.attributes or []:
        if isinstance(attr, types.DocumentAttributeSticker):
            result.append(
                types.DocumentAttributeSticker(
                    alt=attr.alt,
                    stickerset=types.InputStickerSetEmpty(),
                    mask=getattr(attr, "mask", None),
                )
            )
        elif isinstance(attr, SAFE_DOCUMENT_ATTRIBUTES):
            result.append(attr)
    return result


async def load_emoji_flags(
    reader: TelegramClient,
    document_ids: Iterable[int],
    emoji_free: dict[int, bool],
) -> None:
    missing = sorted({i for i in document_ids if i not in emoji_free})
    for start in range(0, len(missing), 100):
        chunk = missing[start : start + 100]
        try:
            documents = await reader(
                functions.messages.GetCustomEmojiDocumentsRequest(document_id=chunk)
            )
            found: set[int] = set()
            for document in documents:
                free = any(
                    isinstance(attr, types.DocumentAttributeCustomEmoji) and bool(attr.free)
                    for attr in (document.attributes or [])
                )
                emoji_free[document.id] = free
                found.add(document.id)
            for document_id in chunk:
                if document_id not in found:
                    emoji_free[document_id] = False
        except RPCError:
            for document_id in chunk:
                emoji_free[document_id] = False


def filter_entities(message: Any) -> list[Any]:
    return [e for e in (message.entities or []) if isinstance(e, ALLOWED_ENTITIES)]


def custom_emoji_ids(ents: Any) -> list[int]:
    if isinstance(ents, list):
        return [i for x in ents for i in custom_emoji_ids(x)]
    return [ents.document_id] if isinstance(ents, CUSTOM_EMOJI) else []


def has_custom_emoji(ents: Any) -> bool:
    return bool(custom_emoji_ids(ents))


def strip_custom_emoji(ents: Any, keep_free: dict[int, bool] | None = None) -> Any:
    if isinstance(ents, list):
        return [
            strip_custom_emoji(x, keep_free)
            for x in ents
            if not (
                isinstance(x, CUSTOM_EMOJI)
                and not (keep_free and keep_free.get(x.document_id, False))
            )
        ]
    return ents


def is_emoji_error(exc: Exception) -> bool:
    msg = str(exc).upper()
    return any(k in msg for k in ("EMOJI", "DOCUMENT_INVALID", "ENTITY", "ENTITIES"))


def utf16_len(text: str) -> int:
    return len(text.encode("utf-16-le")) // 2


def split_text(text: str, entities: list[Any], limit: int) -> list[tuple[str, list[Any]]]:
    units = struct.unpack(f"<{utf16_len(text)}H", text.encode("utf-16-le"))
    total, start = len(units), 0
    result: list[tuple[str, list[Any]]] = []
    while start < total:
        if total - start <= limit:
            end = nxt = total
        else:
            end = start + limit
            cut = next((i for i in range(end, start, -1) if chr(units[i]).isspace()), None)
            if cut is not None:
                end, nxt = cut, cut + 1
            else:
                if 0xD800 <= units[end - 1] < 0xDC00:
                    end -= 1
                nxt = end
        chunk = struct.pack(f"<{end - start}H", *units[start:end]).decode("utf-16-le")
        if chunk.strip():
            chunk_ents = []
            for e in entities:
                a, b = max(e.offset, start), min(e.offset + e.length, end)
                if b > a:
                    clone = copy.copy(e)
                    clone.offset, clone.length = a - start, b - a
                    chunk_ents.append(clone)
            result.append((chunk, chunk_ents))
        start = nxt
    return result


def _button_url(button: Any) -> str | None:
    kind = getattr(button, "type", None)
    if isinstance(kind, types.InlineButtonTypeUrl):
        return str(kind.url)
    legacy = getattr(types, "KeyboardButtonUrl", None)
    return str(button.url) if legacy is not None and isinstance(button, legacy) else None


def build_buttons(message: Any) -> list[list[Any]] | None:
    markup = getattr(message, "reply_markup", None)
    if not isinstance(markup, types.ReplyInlineMarkup):
        return None
    rows = [
        [Button.url(b.text, url) for b in row.buttons if (url := _button_url(b))]
        for row in markup.rows
    ]
    rows = [r for r in rows if r]
    return rows or None


def has_web_preview(message: Any) -> bool:
    return isinstance(message.media, types.MessageMediaWebPage)
