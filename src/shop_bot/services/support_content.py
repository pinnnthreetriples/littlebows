"""Store the supported Telegram content without retaining raw updates or source messages."""

from typing import Any

from aiogram.types import Message

from shop_bot.services.errors import Notice
from shop_bot.services.i18n import mark

KINDS = ("video", "document", "voice", "audio", "sticker", "video_note")
UNSUPPORTED = mark("Отправьте текст, фото, видео, файл, голосовое сообщение, аудио или стикер.")


def entities(values: object) -> list[dict[str, Any]]:
    if not isinstance(values, list):
        return []
    return [value.model_dump(mode="json", exclude_none=True) for value in values]


def content(message: Message) -> dict[str, Any]:
    if message.text is not None:
        return {"type": "text", "text": message.text, "entities": entities(message.entities)}
    media = message.photo[-1] if message.photo else None
    kind = "photo" if media else ""
    for candidate in KINDS:
        value = getattr(message, candidate)
        if value is not None:
            kind, media = candidate, value
            break
    if media is None:
        raise Notice(UNSUPPORTED)
    return {
        "type": kind,
        "file_id": media.file_id,
        "file_unique_id": media.file_unique_id,
        "caption": message.caption or "",
        "caption_entities": entities(message.caption_entities),
        "file_name": getattr(media, "file_name", None),
        "mime_type": getattr(media, "mime_type", None),
        "file_size": getattr(media, "file_size", None),
        "source_message_id": message.message_id,
        "media_group_id": message.media_group_id,
    }


def message_content(value: dict[str, Any]) -> tuple[str, str, list[dict[str, Any]]]:
    return (
        value["type"],
        value.get("text", value.get("caption", "")),
        value.get("entities", value.get("caption_entities", [])),
    )


def delivery_parts(value: dict[str, Any]) -> list[dict[str, Any]]:
    """Each part is one API call; role identifies actual answer content separately from a label."""
    if value["type"] == "text":
        return [{**value, "role": "content"}]
    if value["type"] == "album":
        items = [
            {
                "type": item["type"],
                "media": item["file_id"],
                "caption": item.get("caption", ""),
                "caption_entities": item.get("caption_entities", []),
            }
            for item in value["items"]
        ]
        return [{"type": "album", "items": items, "role": "content"}]
    return [{**value, "role": "content"}]
