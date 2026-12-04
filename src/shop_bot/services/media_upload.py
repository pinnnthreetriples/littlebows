"""The picture, GIF or video an admin sends for a screen, as a Telegram file id.

A photo, an animation and a video already have one. A file sent as a document has none of the
right kind, so it is downloaded and sent again to the admin's own chat, which gives its id; the
copy is deleted from there (as `restore.py` does for the pictures of a backup)."""

import logging
from contextlib import suppress
from dataclasses import dataclass
from pathlib import Path

import aiohttp
from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.types import BufferedInputFile, Message

from shop_bot.services.errors import Notice
from shop_bot.services.render import Media

logger = logging.getLogger(__name__)
MAX_BYTES = 10 * 1024 * 1024
VIDEO_EXTENSIONS = {".mp4", ".webm", ".mov"}
NOT_MEDIA = f"Нужно фото, GIF или видео (до {MAX_BYTES // 1024 // 1024} МБ)."
TOO_BIG = f"Файл больше {MAX_BYTES // 1024 // 1024} МБ."
# Errors of the download itself: their text holds the download URL with the bot token.
DOWNLOAD_ERRORS = (TelegramAPIError, aiohttp.ClientError, TimeoutError)


@dataclass(frozen=True)
class Picked:
    """What of the admin's message becomes the media."""

    kind: str
    file_id: str
    size: int
    document: bool = False
    name: str = ""
    mime: str = ""


def document_kind(mime: str | None, name: str | None) -> str | None:
    """«animation» for a GIF file, «video» for a video file, None for anything else."""
    extension = Path(name or "").suffix.lower()
    if mime == "image/gif" or extension == ".gif":
        return "animation"
    if (mime or "").startswith("video/") or extension in VIDEO_EXTENSIONS:
        return "video"
    return None


def pick(message: Message) -> Picked | None:
    """The media of the message, in the order Telegram fills it: a GIF also has a `document`,
    so the animation comes before it."""
    if message.animation:
        return Picked("animation", message.animation.file_id, message.animation.file_size or 0)
    if message.video:
        return Picked("video", message.video.file_id, message.video.file_size or 0)
    if message.photo:
        photo = message.photo[-1]
        return Picked("photo", photo.file_id, photo.file_size or 0)
    document = message.document
    kind = document_kind(document.mime_type, document.file_name) if document else None
    if document is None or kind is None:
        return None
    return Picked(
        kind,
        document.file_id,
        document.file_size or 0,
        True,
        document.file_name or "",
        document.mime_type or "",
    )


async def to_media(bot: Bot, chat_id: int, data: bytes, filename: str, mime: str = "") -> Media:
    """Uploads a GIF or video file to `chat_id` and keeps the file id Telegram gives it."""
    kind = document_kind(mime, filename)
    if kind is None:
        raise Notice(NOT_MEDIA)
    upload = BufferedInputFile(
        data, filename=filename or f"screen.{'gif' if kind == 'animation' else 'mp4'}"
    )
    try:
        if kind == "animation":
            sent = await bot.send_animation(chat_id, upload, disable_notification=True)
        else:
            sent = await bot.send_video(chat_id, upload, disable_notification=True)
    except TelegramAPIError as error:
        raise Notice(f"Telegram не принял файл: {error.message}") from error
    with suppress(TelegramAPIError):
        await bot.delete_message(chat_id, sent.message_id)
    if sent.animation:
        return Media(sent.animation.file_id, "animation")
    if sent.video:
        return Media(sent.video.file_id, "video")
    raise Notice("Telegram не принял файл: нужен GIF или MP4.")


async def _download(bot: Bot, file_id: str) -> bytes:
    try:
        buffer = await bot.download(file_id)
    except DOWNLOAD_ERRORS as error:
        logger.warning("Screen media download failed: %s", type(error).__name__)
        raise Notice("Не получилось скачать файл. Попробуйте ещё раз.") from error
    if buffer is None:
        raise Notice("Не получилось скачать файл. Попробуйте ещё раз.")
    return buffer.read()


async def media_from_message(bot: Bot, chat_id: int, message: Message) -> Media:
    """The media an admin's message holds; `chat_id` is where a document is uploaded to get its
    file id. Raises Notice with what to fix."""
    picked = pick(message)
    if picked is None:
        raise Notice(NOT_MEDIA)
    if picked.size > MAX_BYTES:
        raise Notice(TOO_BIG)
    if not picked.document:
        return Media(picked.file_id, picked.kind)
    data = await _download(bot, picked.file_id)
    if len(data) > MAX_BYTES:
        raise Notice(TOO_BIG)
    return await to_media(bot, chat_id, data, picked.name, picked.mime)
