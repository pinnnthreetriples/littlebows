"""GIFs and videos in the test chat: a screen held as one, or a file an admin sends."""

from typing import Any

from aiogram.methods import TelegramMethod
from aiogram.types import Animation, PhotoSize, Video

SCREEN_MEDIA = {"SendAnimation", "SendVideo"}
SENT_KINDS = {"SendPhoto": "photo", "SendAnimation": "animation", "SendVideo": "video"}


def is_screen_media(method: TelegramMethod[Any]) -> bool:
    """A screen sent as a GIF or a video. A delivered video is a plain copy: it has no parse mode."""
    return type(method).__name__ in SCREEN_MEDIA and getattr(method, "parse_mode", "") is None


def media_of(method: TelegramMethod[Any]) -> tuple[str, str] | None:
    """(kind, file id) of the media a sent or edited screen carries; None for text."""
    fields = method.model_dump()
    edited = fields.get("media") or {}
    kind = edited.get("type") or SENT_KINDS.get(type(method).__name__)
    if kind not in ("photo", "animation", "video"):
        return None
    given = edited.get("media") or fields.get(kind)
    return kind, given if isinstance(given, str) else "uploaded"


def caption_of(method: TelegramMethod[Any]) -> str | None:
    """The caption of a sent media, or of the media an edit puts in (it lives inside it)."""
    fields = method.model_dump()
    return fields.get("caption") or (fields.get("media") or {}).get("caption")


def media_fields(method: TelegramMethod[Any]) -> dict[str, Any]:
    """The `Message` fields of the photo, GIF or video a call produces ({} for text)."""
    found = media_of(method)
    if found is None:
        return {}
    kind, file_id = found
    if kind == "photo":
        return {"photo": [PhotoSize(file_id="p", file_unique_id="p", width=1, height=1)]}
    size = {"file_id": file_id, "file_unique_id": file_id, "width": 1, "height": 1, "duration": 1}
    return {kind: Animation(**size) if kind == "animation" else Video(**size)}
