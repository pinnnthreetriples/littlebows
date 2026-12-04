from io import BytesIO
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock

import aiohttp
import pytest
from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import SendAnimation

from shop_bot.services.errors import Notice
from shop_bot.services.media_upload import (
    MAX_BYTES,
    document_kind,
    media_from_message,
    pick,
    to_media,
)
from shop_bot.services.render import Media


def message(**content: Any) -> Any:
    empty = dict.fromkeys(("animation", "video", "photo", "document"))
    return SimpleNamespace(**{**empty, **content})


def file(file_id: str, size: int | None = 100, **extra: Any) -> SimpleNamespace:
    return SimpleNamespace(file_id=file_id, file_size=size, **extra)


def document(name: str | None, mime: str | None = None, size: int = 100) -> SimpleNamespace:
    return file("doc", size, file_name=name, mime_type=mime)


@pytest.mark.parametrize(
    ("mime", "name", "kind"),
    [
        ("image/gif", "a", "animation"),
        (None, "A.GIF", "animation"),
        ("video/mp4", "a", "video"),
        (None, "a.mp4", "video"),
        (None, "a.webm", "video"),
        ("application/octet-stream", "a.MOV", "video"),
        ("image/jpeg", "a.jpg", None),
        ("application/pdf", "a.pdf", None),
        (None, None, None),
    ],
)
def test_a_document_is_a_gif_or_a_video_by_its_type_or_its_extension(
    mime: str | None, name: str | None, kind: str | None
) -> None:
    assert document_kind(mime, name) == kind


def test_an_animation_comes_before_the_document_it_also_arrives_as() -> None:
    both = message(animation=file("anim"), document=document("a.mp4", "video/mp4"))
    picked = pick(both)
    assert picked is not None and (picked.kind, picked.file_id, picked.document) == (
        "animation",
        "anim",
        False,
    )


def test_the_order_is_animation_video_photo_document() -> None:
    assert pick(message(video=file("v"), photo=[file("small"), file("big")])).kind == "video"  # type: ignore[union-attr]
    picked = pick(message(photo=[file("small"), file("big")], document=document("a.gif")))
    assert picked is not None and (picked.kind, picked.file_id) == ("photo", "big")
    gif = pick(message(document=document("a.gif", "image/gif")))
    assert gif is not None and gif.document and gif.kind == "animation"
    assert pick(message(document=document("a.pdf", "application/pdf"))) is None
    assert pick(message()) is None


class Telegram:
    """What of the bot a file upload uses."""

    def __init__(self, sent: SimpleNamespace | Exception, data: bytes | Exception = b"gif") -> None:
        self.sent = sent
        self.data = data
        self.download = AsyncMock(side_effect=self._download)
        self.send_animation = AsyncMock(side_effect=self._send)
        self.send_video = AsyncMock(side_effect=self._send)
        self.delete_message = AsyncMock()

    async def _download(self, file_id: str) -> BytesIO:
        if isinstance(self.data, Exception):
            raise self.data
        return BytesIO(self.data)

    async def _send(self, *args: Any, **kwargs: Any) -> SimpleNamespace:
        if isinstance(self.sent, Exception):
            raise self.sent
        return self.sent


def sent(**content: Any) -> SimpleNamespace:
    return SimpleNamespace(**{"message_id": 9, "animation": None, "video": None, **content})


async def test_a_gif_file_gives_an_animation_id_and_the_copy_is_deleted() -> None:
    bot = Telegram(sent(animation=file("new-gif")))
    media = await to_media(bot, 5, b"gif", "fun.gif", "image/gif")  # type: ignore[arg-type]
    assert media == Media("new-gif", "animation")
    upload = bot.send_animation.call_args
    assert upload.args[0] == 5 and upload.kwargs["disable_notification"] is True
    bot.delete_message.assert_awaited_once_with(5, 9)


async def test_a_video_file_gives_a_video_id() -> None:
    bot = Telegram(sent(video=file("new-video")))
    media = await to_media(bot, 5, b"mp4", "clip.mp4", "video/mp4")  # type: ignore[arg-type]
    assert media == Media("new-video", "video")
    bot.send_video.assert_awaited_once()


async def test_telegram_taking_a_video_for_an_animation_is_followed() -> None:
    bot = Telegram(sent(animation=file("anim")))
    media = await to_media(bot, 5, b"mp4", "clip.mp4", "video/mp4")  # type: ignore[arg-type]
    assert media == Media("anim", "animation")


async def test_a_file_telegram_keeps_as_a_document_is_refused() -> None:
    bot = Telegram(sent())
    with pytest.raises(Notice, match="нужен GIF или MP4"):
        await to_media(bot, 5, b"x", "clip.mov", "video/quicktime")  # type: ignore[arg-type]


async def test_telegram_refusing_the_file_says_why() -> None:
    refusal = TelegramBadRequest(
        method=SendAnimation(chat_id=5, animation="x"), message="Bad Request: file is too big"
    )
    bot = Telegram(refusal)
    with pytest.raises(Notice, match="Telegram не принял файл: Bad Request: file is too big"):
        await to_media(bot, 5, b"x", "a.gif", "image/gif")  # type: ignore[arg-type]
    bot.delete_message.assert_not_awaited()


async def test_other_files_are_not_uploaded_at_all() -> None:
    bot = Telegram(sent())
    with pytest.raises(Notice, match="Нужно фото, GIF или видео"):
        await to_media(bot, 5, b"x", "a.pdf", "application/pdf")  # type: ignore[arg-type]
    bot.send_animation.assert_not_awaited()


async def test_ready_made_ids_are_used_as_they_are() -> None:
    bot = Telegram(sent())
    media = await media_from_message(bot, 5, message(video=file("vid")))  # type: ignore[arg-type]
    assert media == Media("vid", "video")
    bot.download.assert_not_awaited()


async def test_the_size_is_checked_before_and_after_downloading() -> None:
    bot = Telegram(sent(animation=file("g")))
    big = message(animation=file("a", MAX_BYTES + 1))
    with pytest.raises(Notice, match="Файл больше 10 МБ."):
        await media_from_message(bot, 5, big)  # type: ignore[arg-type]
    unknown = message(document=document("a.gif", "image/gif", size=0))
    bot.data = b"x" * (MAX_BYTES + 1)
    with pytest.raises(Notice, match="Файл больше 10 МБ."):
        await media_from_message(bot, 5, unknown)  # type: ignore[arg-type]
    bot.send_animation.assert_not_awaited()


@pytest.mark.parametrize("failure", [TimeoutError(), aiohttp.ClientError("url with token")])
async def test_a_failed_download_does_not_leak_its_url(failure: Exception) -> None:
    bot = Telegram(sent(), data=failure)
    with pytest.raises(Notice) as error:
        await media_from_message(bot, 5, message(document=document("a.gif", "image/gif")))  # type: ignore[arg-type]
    assert "token" not in str(error.value) and "скачать" in str(error.value)
