"""Edits of a web chat message, refused as Telegram refuses them.

Telegram answers «message to edit not found» for a message that is gone and «there is no text in
the message to edit» when text and media are mixed up; the bot's handlers rely on those refusals
to send a new message instead (handlers/ui.py), so the web chat gives the same ones."""

from collections.abc import Awaitable, Callable
from datetime import datetime
from typing import Any

from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import (
    EditMessageCaption,
    EditMessageMedia,
    EditMessageReplyMarkup,
    EditMessageText,
    TelegramMethod,
)
from aiogram.types import Chat, Message

from shop_bot.webchat import bodies
from shop_bot.webchat.chat import Body, WebChat
from shop_bot.webchat.files import ref_of

NOT_FOUND = "Bad Request: message to edit not found"
NO_TEXT = "Bad Request: there is no text in the message to edit"
NO_MEDIA = "Bad Request: there is no media in the message to edit"
Edit = Callable[[WebChat, int, Any], Awaitable[Message]]


def _text(method: EditMessageText) -> Callable[[Body], Body | None]:
    def change(body: Body) -> Body | None:
        if body.get("media"):
            return None
        return body | {
            "text": method.text,
            "entities": bodies.entities(method.entities),
            "rows": bodies.rows(method.reply_markup),
        }

    return change


def _caption(method: EditMessageCaption) -> Callable[[Body], Body | None]:
    def change(body: Body) -> Body | None:
        if not body.get("media"):
            return None
        return body | {
            "text": method.caption or "",
            "entities": bodies.entities(method.caption_entities),
            "rows": bodies.rows(method.reply_markup),
        }

    return change


def _media(method: EditMessageMedia) -> Callable[[Body], Body | None]:
    item = method.media
    kind = item.type if item.type in bodies.MEDIA_KINDS else "photo"
    found = bodies.media(kind, ref_of(item.media), getattr(item, "has_spoiler", None))

    def change(body: Body) -> Body | None:
        if not body.get("media") or found is None:
            return None
        return body | {
            "media": found,
            "above": bool(getattr(item, "show_caption_above_media", None)),
            "text": getattr(item, "caption", None) or "",
            "entities": bodies.entities(getattr(item, "caption_entities", None)),
            "rows": bodies.rows(method.reply_markup),
        }

    return change


def _markup(method: EditMessageReplyMarkup) -> Callable[[Body], Body | None]:
    return lambda body: body | {"rows": bodies.rows(method.reply_markup)}


def _edit(make: Callable[[Any], Callable[[Body], Body | None]], refusal: str) -> Edit:
    async def edit(chat: WebChat, user_id: int, method: TelegramMethod[Any]) -> Message:
        message_id = getattr(method, "message_id", None) or 0
        if await chat.store.get(user_id, message_id) is None:
            raise TelegramBadRequest(method, NOT_FOUND)
        changed = await chat.edit(user_id, message_id, make(method))
        if changed is None:
            raise TelegramBadRequest(method, refusal)
        return Message(
            message_id=message_id,
            date=datetime.now(),
            chat=Chat(id=user_id, type="private"),
            text=None if changed.get("media") else changed.get("text"),
            caption=changed.get("text") if changed.get("media") else None,
        )

    return edit


EDITS: dict[type, Edit] = {
    EditMessageText: _edit(_text, NO_TEXT),
    EditMessageCaption: _edit(_caption, NO_MEDIA),
    EditMessageMedia: _edit(_media, NO_MEDIA),
    EditMessageReplyMarkup: _edit(_markup, NOT_FOUND),
}
