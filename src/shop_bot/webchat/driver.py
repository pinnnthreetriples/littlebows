"""Hands what the web user typed or pressed to the bot's dispatcher and returns the answer."""

import logging
from collections.abc import Generator
from contextlib import contextmanager

from aiogram import Dispatcher
from aiogram.types import Update, User

from shop_bot.services.i18n import guess, mark, t, using
from shop_bot.services.web_scope import GUEST_NETWORK, WEB_USER
from shop_bot.webchat import bodies, updates
from shop_bot.webchat.bot import WebBot
from shop_bot.webchat.chat import WebChat
from shop_bot.webchat.hub import Op

logger = logging.getLogger(__name__)
FAILED = mark("Что-то пошло не так, попробуй ещё раз")
MAX_TEXT = 4096


@contextmanager
def scoped(user_id: int, network: str | None = None) -> Generator[None]:
    user, guest_network = WEB_USER.set(user_id), GUEST_NETWORK.set(network)
    try:
        yield
    finally:
        WEB_USER.reset(user)
        GUEST_NETWORK.reset(guest_network)


class Driver:
    def __init__(self, dp: Dispatcher, bot: WebBot, chat: WebChat) -> None:
        self.dp, self.bot, self.chat = dp, bot, chat

    async def say(self, person: User, text: str, network: str | None = None) -> list[Op]:
        """The user typed `text` (or tapped a key of the keyboard under the input); `network` is
        where a guest types from (web_scope.py)."""
        text = text.strip()[:MAX_TEXT]
        if not text:
            return []
        async with self.chat.hub.lock(person.id):
            with scoped(person.id, network), self.chat.hub.collect(person.id) as ops:
                message_id = await self.chat.send(person.id, bodies.typed(text))
                await self._feed(person, updates.typed(person, message_id, text))
            return ops

    async def press(self, person: User, message_id: int, data: str) -> list[Op] | None:
        """The user pressed a button of a message; None when it has no such button."""
        async with self.chat.hub.lock(person.id):
            body = await self.chat.store.get(person.id, message_id)
            if body is None or data not in bodies.buttons_of(body):
                return None
            with scoped(person.id), self.chat.hub.collect(person.id) as ops:
                await self._feed(person, updates.pressed(person, message_id, body, data))
            return ops

    async def _feed(self, person: User, update: Update) -> None:
        try:
            await self.dp.feed_update(self.bot, update)
        except Exception:
            logger.exception("Web chat update of %s failed", person.id)
            with using(person.language_code or guess(None)):
                await self.chat.toast(person.id, t(FAILED), alert=False)
