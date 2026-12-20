"""Messages the shop starts on its own (a purchase, a prize, a reminder).

`send_screen` sends through `messages.send` with the bot the caller already has and reports
failures in these words, so a caller handles one set of errors:

- `Unreachable`: the user cannot be messaged and will not be (blocked the bot);
- `RetryLater`: asked to slow down; `retry_after` is in seconds;
- `SendFailed`: a passing failure, worth trying again."""

import logging

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError, TelegramForbiddenError, TelegramRetryAfter

from shop_bot.services.messages import send
from shop_bot.services.render import Rendered

logger = logging.getLogger(__name__)


class MessengerError(Exception):
    pass


class Unreachable(MessengerError):
    pass


class SendFailed(MessengerError):
    pass


class RetryLater(SendFailed):
    def __init__(self, retry_after: float) -> None:
        super().__init__(f"retry after {retry_after}s")
        self.retry_after = retry_after


async def send_screen(bot: Bot, user_id: int, screen: Rendered) -> int:
    """Sends `screen` to the user's private chat: the message's id."""
    try:
        return (await send(bot, user_id, screen)).message_id
    except TelegramRetryAfter as error:
        raise RetryLater(error.retry_after) from error
    except TelegramForbiddenError as error:
        raise Unreachable(str(error)) from error
    except TelegramAPIError as error:
        raise SendFailed(str(error)) from error
