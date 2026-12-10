"""The Telegram updates a web chat's typing and pressing become, as the bot's handlers expect.

A pressed button's message is rebuilt from what the page shows (its text, media and buttons),
so a handler that looks at it (has it a picture? which keyboard?) sees what Telegram would give."""

from datetime import datetime
from itertools import count
from typing import Any
from uuid import uuid4

from aiogram.types import (
    Animation,
    CallbackQuery,
    Chat,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    Message,
    MessageEntity,
    PhotoSize,
    Update,
    User,
    Video,
    WebAppInfo,
)

from shop_bot.services.identity import is_web_guest

CALLBACK_PREFIX = "web"
GUEST_NAME = "Анон с сайта"  # a site guest has no name; texts greet them and admins see them by it
_ids = count(1)


def person(user_id: int, first_name: str, username: str | None, lang: str | None) -> User:
    return User(
        id=user_id,
        is_bot=False,
        first_name=GUEST_NAME if is_web_guest(user_id) or not first_name else first_name,
        username=username,
        language_code=lang,
    )


def _chat(user: User) -> Chat:
    return Chat(id=user.id, type="private", first_name=user.first_name, username=user.username)


def typed(user: User, message_id: int, text: str) -> Update:
    command = text.split(maxsplit=1)[0] if text.startswith("/") else ""
    entities = (
        [MessageEntity(type="bot_command", offset=0, length=len(command))] if command else None
    )
    message = Message(
        message_id=message_id,
        date=datetime.now(),
        chat=_chat(user),
        from_user=user,
        text=text,
        entities=entities,
    )
    return Update(update_id=next(_ids), message=message)


def _button(item: dict[str, Any]) -> InlineKeyboardButton:
    if "data" in item:
        return InlineKeyboardButton(text=item["text"], callback_data=item["data"])
    if "app" in item:
        return InlineKeyboardButton(text=item["text"], web_app=WebAppInfo(url=item["app"]))
    return InlineKeyboardButton(text=item["text"], url=item["url"])  # bodies.rows keeps no other


def _media(media: dict[str, Any] | None) -> dict[str, Any]:
    if not media:
        return {}
    ref: str = media["ref"]
    unique = ref[-32:]
    if media["kind"] == "video":
        video = Video(file_id=ref, file_unique_id=unique, width=1, height=1, duration=1)
        return {"video": video}
    if media["kind"] == "animation":
        gif = Animation(file_id=ref, file_unique_id=unique, width=1, height=1, duration=1)
        return {"animation": gif}
    return {"photo": [PhotoSize(file_id=ref, file_unique_id=unique, width=1, height=1)]}


def shown(user: User, message_id: int, body: dict[str, Any]) -> Message:
    """The message as the bot sent it."""
    media = _media(body.get("media"))
    text, found = body.get("text") or "", [MessageEntity(**e) for e in body.get("entities") or []]
    rows = [[_button(item) for item in row] for row in body.get("rows") or []]
    return Message(
        message_id=message_id,
        date=datetime.fromtimestamp(body.get("at") or 0),
        chat=_chat(user),
        text=None if media else text,
        entities=None if media else found,
        caption=text if media else None,
        caption_entities=found if media else None,
        reply_markup=InlineKeyboardMarkup(inline_keyboard=rows) if rows else None,
        **media,
    )


def pressed(user: User, message_id: int, body: dict[str, Any], data: str) -> Update:
    query = CallbackQuery(
        id=f"{CALLBACK_PREFIX}{uuid4().hex}",
        from_user=user,
        chat_instance=CALLBACK_PREFIX,
        message=shown(user, message_id, body),
        data=data,
    )
    return Update(update_id=next(_ids), callback_query=query)
