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


def may_pass(error: Exception) -> bool:
    """Whether a failed send is worth another try: anything but Telegram's refusal, whether it comes
    as it is or in messenger.py's words (the original is then the cause)."""
    found = error if isinstance(error, TelegramAPIError) else error.__cause__
    return not isinstance(found, TelegramAPIError) or is_passing(found)
