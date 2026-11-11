"""Send saved support content without relying on the source chat message."""

from typing import Any

from aiogram import Bot
from aiogram.types import (
    InlineKeyboardMarkup,
    InputMediaPhoto,
    InputMediaVideo,
    Message,
)

from shop_bot.services.entities import load_entities

FILE_METHODS = {
    "photo": "send_photo",
    "video": "send_video",
    "document": "send_document",
    "voice": "send_voice",
    "audio": "send_audio",
    "sticker": "send_sticker",
    "video_note": "send_video_note",
}


def _media(item: dict[str, Any]) -> InputMediaPhoto | InputMediaVideo:
    fields: dict[str, Any] = {
        "media": item.get("media") or item["file_id"],
        "caption": item.get("caption") or None,
        "caption_entities": load_entities(item.get("caption_entities")),
        "parse_mode": None,
    }
    return InputMediaVideo(**fields) if item["type"] == "video" else InputMediaPhoto(**fields)


async def send_payload(
    bot: Bot,
    chat_id: int,
    payload: dict[str, Any],
    markup: InlineKeyboardMarkup | None = None,
) -> list[Message]:
    """One API call; caller persists results and controls retries. Never alters screens."""
    kind = payload["type"]
    if kind == "album":
        return await bot.send_media_group(chat_id, [_media(item) for item in payload["items"]])
    if kind == "text":
        message = await bot.send_message(
            chat_id,
            payload["text"],
            entities=load_entities(payload.get("entities")),
            parse_mode=None,
            reply_markup=markup,
        )
        return [message]
    method = getattr(bot, FILE_METHODS[kind])
    fields: dict[str, Any] = {kind: payload["file_id"], "reply_markup": markup}
    if kind not in ("sticker", "video_note"):
        fields.update(
            caption=payload.get("caption") or None,
            caption_entities=load_entities(payload.get("caption_entities")),
            parse_mode=None,
        )
    return [await method(chat_id, **fields)]
