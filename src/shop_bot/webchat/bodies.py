"""A message of the web chat as the page draws it (`body`), made from what the bot sent.

    {"out": true, "text": "...",
     "entities": [{"type", "offset", "length", "url"?, "custom_emoji_id"?}],
     "media": {"kind": "photo" | "video" | "animation", "ref": "...", "spoiler": bool} | null,
     "rows": [[{"text", "style"?, "icon"?, "data" | "url" | "app"}]], "at": 1700000000}

`ref` names the file for files.py; `icon` and `custom_emoji_id` are custom emoji ids (emoji.py).
Offsets count UTF-16 units, as Telegram's and JavaScript's."""

import time
from typing import Any

from aiogram.types import (
    InlineKeyboardMarkup,
    MessageEntity,
    ReplyKeyboardMarkup,
    ReplyKeyboardRemove,
)

ENTITY_TYPES = frozenset(
    {
        "bold",
        "italic",
        "underline",
        "strikethrough",
        "spoiler",
        "code",
        "pre",
        "text_link",
        "url",
        "email",
        "mention",
        "blockquote",
        "expandable_blockquote",
        "custom_emoji",
    }
)
MEDIA_KINDS = ("photo", "video", "animation")


def entities(found: list[MessageEntity] | None) -> list[dict[str, Any]]:
    kept = []
    for entity in found or []:
        if entity.type not in ENTITY_TYPES:
            continue
        item: dict[str, Any] = {"type": entity.type, "offset": entity.offset}
        item["length"] = entity.length
        if entity.url:
            item["url"] = entity.url
        if entity.custom_emoji_id:
            item["custom_emoji_id"] = entity.custom_emoji_id
        kept.append(item)
    return kept


def _button(button: Any) -> dict[str, Any] | None:
    item: dict[str, Any] = {"text": button.text}
    if getattr(button, "style", None):
        item["style"] = button.style
    if button.icon_custom_emoji_id:
        item["icon"] = button.icon_custom_emoji_id
    if button.callback_data:
        item["data"] = button.callback_data
    elif button.url:
        item["url"] = button.url
    elif button.web_app:
        item["app"] = button.web_app.url
    else:
        return None  # a game, an inline query, a copy button: not in this shop
    return item


def rows(markup: Any) -> list[list[dict[str, Any]]]:
    if not isinstance(markup, InlineKeyboardMarkup):
        return []
    found = [[b for b in map(_button, row) if b is not None] for row in markup.inline_keyboard]
    return [row for row in found if row]


def _key(button: Any) -> dict[str, str]:
    key = {"text": button.text}
    if button.style:
        key["style"] = button.style  # its colour, as in Telegram
    if button.icon_custom_emoji_id:
        key["icon"] = button.icon_custom_emoji_id
    return key


def keyboard(markup: Any) -> list[list[dict[str, str]]] | None | bool:
    """The reply keyboard as rows of keys ({text, style?, icon?}); None when it is removed, False
    when not touched."""
    if isinstance(markup, ReplyKeyboardRemove):
        return None
    if isinstance(markup, ReplyKeyboardMarkup):
        return [[_key(button) for button in row] for row in markup.keyboard if row]
    return False


def text_body(text: str, found: list[MessageEntity] | None, markup: Any) -> dict[str, Any]:
    return {
        "out": True,
        "text": text,
        "entities": entities(found),
        "media": None,
        "rows": rows(markup),
        "at": int(time.time()),
    }


def media(kind: str, ref: str | None, spoiler: bool | None) -> dict[str, Any] | None:
    if ref is None:
        return None
    return {"kind": kind if kind in MEDIA_KINDS else "photo", "ref": ref, "spoiler": bool(spoiler)}


def service(text: str) -> dict[str, Any]:
    """A grey line in the middle of the chat: something that happened elsewhere."""
    return {"out": True, "service": True, "text": text, "entities": [], "media": None, "rows": []}


def typed(text: str) -> dict[str, Any]:
    """What the user typed: their own bubble."""
    return {
        "out": False,
        "text": text,
        "entities": [],
        "media": None,
        "rows": [],
        "at": int(time.time()),
    }


def buttons_of(body: dict[str, Any]) -> set[str]:
    """The callback data of the message's buttons: only these can be pressed on it."""
    return {b["data"] for row in body.get("rows") or [] for b in row if "data" in b}


def icons_of(rows: list[list[dict[str, Any]]]) -> set[str]:
    """The custom emoji of buttons' or keys' icons."""
    return {str(item["icon"]) for row in rows for item in row if item.get("icon")}


def emoji_of(body: dict[str, Any]) -> set[str]:
    """The custom emoji the message shows: in its text and on its buttons."""
    found = {
        str(e["custom_emoji_id"]) for e in body.get("entities") or [] if e.get("custom_emoji_id")
    }
    return found | icons_of(body.get("rows") or [])
