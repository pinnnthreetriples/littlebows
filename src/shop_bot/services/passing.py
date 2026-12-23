"""Telegram did not refuse, it could not answer now: the connection broke, its server failed or it
asked to wait. In aiogram these are TelegramAPIErrors too, like a real refusal.

An edit or a deletion may then always be repeated. A send may not, except after «wait»
(TelegramRetryAfter): when the connection broke, the message may be in the chat already."""

from aiogram.exceptions import (
    TelegramAPIError,
    TelegramEntityTooLarge,
    TelegramNetworkError,
    TelegramRetryAfter,
    TelegramServerError,
)


def is_passing(error: TelegramAPIError) -> bool:
    if isinstance(error, TelegramEntityTooLarge):  # a TelegramNetworkError by class only
        return False
    return isinstance(error, TelegramNetworkError | TelegramServerError | TelegramRetryAfter)
