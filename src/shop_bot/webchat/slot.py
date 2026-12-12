"""A video put into a text message on the page («Готовим ваше видео…», services/video_media.py).

Telegram lets a bot turn a text message into a video one; the page shows no videos (bot.py sends
them to Telegram). So that edit becomes the video sent to Telegram, protected as the shop's
videos are, and the waiting message leaves the page."""

from typing import Any

from aiogram.methods import EditMessageMedia, SendAnimation, SendAudio, SendDocument, SendVideo
from aiogram.methods.base import TelegramMethod
from aiogram.types import (
    InputMediaAnimation,
    InputMediaAudio,
    InputMediaDocument,
    InputMediaVideo,
)

SENDS: dict[type, tuple[type[TelegramMethod[Any]], str]] = {
    InputMediaVideo: (SendVideo, "video"),
    InputMediaDocument: (SendDocument, "document"),
    InputMediaAnimation: (SendAnimation, "animation"),
    InputMediaAudio: (SendAudio, "audio"),
}


def as_send(method: EditMessageMedia) -> TelegramMethod[Any] | None:
    """The send the edit stands for; None for a picture, which the page shows itself."""
    item = method.media
    found = SENDS.get(type(item))
    if found is None or not isinstance(method.chat_id, int):
        return None
    send, field = found
    return send(
        chat_id=method.chat_id,
        caption=item.caption,
        caption_entities=item.caption_entities,
        parse_mode=item.parse_mode,
        reply_markup=method.reply_markup,
        protect_content=True,
        **{field: item.media},
    )
