"""A call of the bot as it waits in the store for a guest's Telegram (guests.py), and back."""

from typing import Any

from aiogram import methods
from aiogram.methods import TelegramMethod
from pydantic import ValidationError


def waiting_call(method: TelegramMethod[Any]) -> dict[str, Any] | None:
    """The call as it can wait in the store; None for one that cannot (a file from disk)."""
    try:
        data = method.model_dump(mode="json", exclude_none=True)
    except (TypeError, ValueError):  # pydantic's serialization error is a ValueError
        return None
    return {"type": type(method).__name__, "data": data}


def made_call(call: dict[str, Any], chat_id: int) -> TelegramMethod[Any] | None:
    """A waiting call, made for the Telegram chat `chat_id`."""
    kind = getattr(methods, str(call.get("type") or ""), None)
    if not (isinstance(kind, type) and issubclass(kind, TelegramMethod)):
        return None
    try:
        return kind.model_validate({**call.get("data", {}), "chat_id": chat_id})
    except ValidationError:
        return None
