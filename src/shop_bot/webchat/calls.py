"""A call of the bot as it waits in the store for a guest's Telegram (guests.py), and back."""

from typing import Any

from aiogram import methods
from aiogram.client.default import Default
from aiogram.methods import SendMessage, TelegramMethod
from aiogram.types import InlineKeyboardMarkup
from pydantic import ValidationError

# A Stars invoice link. Telegram lets only the invoice's owner pay it (services/stars.py), and a
# guest has no Telegram account yet: the guest opens the bot first and pays there.
PAY_LINKS = ("https://t.me/$", "https://t.me/invoice/")


def waiting_call(method: TelegramMethod[Any]) -> dict[str, Any] | None:
    """The call as it can wait in the store; None for one that cannot (a file from disk)."""
    try:
        data = method.model_dump(mode="json", exclude_none=True)
    except (TypeError, ValueError):  # pydantic's serialization error is a ValueError
        return None
    return {"type": type(method).__name__, "data": data}


def pays_in_telegram(method: TelegramMethod[Any]) -> bool:
    markup = getattr(method, "reply_markup", None)
    return isinstance(markup, InlineKeyboardMarkup) and any(
        (button.url or "").startswith(PAY_LINKS) for row in markup.inline_keyboard for button in row
    )


def relinked(markup: InlineKeyboardMarkup, link: str) -> InlineKeyboardMarkup:
    """The markup with its pay buttons opening `link` instead."""
    rows = [
        [
            button.model_copy(update={"url": link})
            if (button.url or "").startswith(PAY_LINKS)
            else button
            for button in row
        ]
        for row in markup.inline_keyboard
    ]
    return InlineKeyboardMarkup(inline_keyboard=rows)


def pay_call(method: TelegramMethod[Any]) -> dict[str, Any] | None:
    """The invoice screen as a new message, to wait for the guest's Telegram; None without text.
    Marked "pay": a newer invoice screen replaces it."""
    text = getattr(method, "text", None)
    entities = getattr(method, "entities" if text is not None else "caption_entities", None)
    text = text if text is not None else getattr(method, "caption", None)
    if not text:
        return None
    message = SendMessage(
        chat_id=0,
        text=text,
        entities=entities,
        parse_mode=getattr(method, "parse_mode", None),
        reply_markup=getattr(method, "reply_markup", None),
    )
    unset = {name: None for name, value in message if isinstance(value, Default)}
    call = waiting_call(message.model_copy(update=unset))  # a Default cannot be stored
    return call if call is None else {**call, "pay": True}


def made_call(call: dict[str, Any], chat_id: int) -> TelegramMethod[Any] | None:
    """A waiting call, made for the Telegram chat `chat_id`."""
    kind = getattr(methods, str(call.get("type") or ""), None)
    if not (isinstance(kind, type) and issubclass(kind, TelegramMethod)):
        return None
    try:
        return kind.model_validate({**call.get("data", {}), "chat_id": chat_id})
    except ValidationError:
        return None
