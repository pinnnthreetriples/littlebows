"""Messages the shop starts on its own (a purchase, a prize, a reminder), for either messenger.

`send_screen` picks the channel by the id (`identity.platform_of`): Telegram goes through
`messages.send` with the bot the caller already has; Discord goes through the sender the Discord
runner installs with `set_discord`, so services never import discord.py. Both report failures in
the same words, so a caller handles one set of errors:

- `Unreachable`: the user cannot be messaged and will not be (blocked the bot, DMs closed);
- `RetryLater`: asked to slow down; `retry_after` is in seconds;
- `SendFailed`: a passing failure, worth trying again."""

import logging
from typing import Protocol

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError, TelegramForbiddenError, TelegramRetryAfter
from aiogram.types import MessageEntity

from shop_bot.services.identity import is_discord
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


class DiscordSender(Protocol):
    async def send_screen(self, user_id: int, screen: Rendered) -> None:
        """Raises Unreachable, RetryLater or SendFailed."""


_discord: DiscordSender | None = None


def set_discord(sender: DiscordSender | None) -> None:
    """Called when the Discord client is up (None when it stops)."""
    global _discord
    _discord = sender


async def send_screen(bot: Bot, user_id: int, screen: Rendered) -> int | None:
    """Sends `screen` to the user's private chat in their messenger: the Telegram message's id
    (None in Discord)."""
    if is_discord(user_id):
        if _discord is None:
            raise SendFailed("the Discord client is not running")
        await _discord.send_screen(user_id, screen)
        return None
    try:
        return (await send(bot, user_id, screen)).message_id
    except TelegramRetryAfter as error:
        raise RetryLater(error.retry_after) from error
    except TelegramForbiddenError as error:
        raise Unreachable(str(error)) from error
    except TelegramAPIError as error:
        raise SendFailed(str(error)) from error


async def send_text(
    bot: Bot, user_id: int, text: str, entities: list[MessageEntity] | None = None
) -> bool:
    """A plain message; False when the user cannot be reached (now or ever)."""
    try:
        await send_screen(bot, user_id, Rendered(text=text, entities=entities or []))
    except MessengerError as error:
        logger.info("Message to %s not sent: %s", user_id, error)
        return False
    return True
