"""Guests of the web version (services/web_guests.py) on the bot's side.

A guest has no Telegram chat, so whatever the bot sends one — an answer, a reminder, a broadcast,
a prize — is shown on the site: `GuestRoute` sits on the shop bot's session and hands such calls
to the web chat's session, as if the guest were on the page. What only Telegram can do (an
invoice, a protected video) waits there (bot.py) until the guest opens the bot in Telegram; then
`Adoption` makes those calls in the Telegram chat and tells the guest's page that the account
moved. The page gets no session of the Telegram account: whoever opened the link may not be the
one on the page. The account's owner signs in with the bot's link (handlers/user/start.py).

A call is taken from the store just before it is made, never to be made again: a failed one is
not repeated (Telegram may have it: an invoice must not come twice). What a stop of the bot left
not taken is made at the next start (`Adoption.resume`)."""

import asyncio
import logging
from typing import Any

from aiogram import Bot
from aiogram.client.session.base import BaseSession
from aiogram.client.session.middlewares.base import (
    BaseRequestMiddleware,
    NextRequestMiddlewareType,
)
from aiogram.exceptions import TelegramAPIError
from aiogram.methods import TelegramMethod
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services.identity import is_web_guest
from shop_bot.services.web_scope import web_user
from shop_bot.webchat.calls import made_call
from shop_bot.webchat.chat import WebChat
from shop_bot.webchat.driver import scoped

logger = logging.getLogger(__name__)

RESUME_SECONDS = 10  # the bot starts first


class GuestRoute(BaseRequestMiddleware):
    """On the shop bot's session: a call for a guest's chat goes to the web chat's `session`."""

    def __init__(self, session: BaseSession) -> None:
        self.session = session

    async def __call__(
        self, make_request: NextRequestMiddlewareType[Any], bot: Bot, method: TelegramMethod[Any]
    ) -> Any:
        chat_id = getattr(method, "chat_id", None)
        if isinstance(chat_id, int) and is_web_guest(chat_id) and web_user() != chat_id:
            with scoped(chat_id):
                return await self.session.make_request(bot, method)
        return await make_request(bot, method)


class Adoption:
    """services.web_guests.WebSide: the guest opened the bot in Telegram as `user_id`."""

    def __init__(self, chat: WebChat) -> None:
        self.chat = chat

    async def adopted(self, bot: Bot, guest_id: int, user_id: int) -> None:
        while (call := await self.chat.store.take_waiting(guest_id)) is not None:
            method = made_call(call, user_id)
            if method is None:
                continue
            try:
                await bot(method)
            except TelegramAPIError as error:  # the others still go; the guest can ask again
                logger.warning("A call the guest %s left for Telegram failed: %s", guest_id, error)
            except Exception:  # a bug: reported, and the others still go
                logger.exception("A call the guest %s left for Telegram failed", guest_id)
        await self.chat.store.move(guest_id, user_id)
        await self.chat.hub.farewell(guest_id, {"op": "moved"})

    async def resume(self, bot: Bot, maker: async_sessionmaker) -> None:
        """At the start: the calls still waiting of guests who are a Telegram account already."""
        await asyncio.sleep(RESUME_SECONDS)
        for guest_id in await self.chat.store.waiting_users():
            try:
                async with maker() as session:
                    record = await Uow(session).web_chat.guest(guest_id)
                if record is not None and record.merged_into is not None:
                    await self.adopted(bot, guest_id, record.merged_into)
            except Exception:  # one guest's trouble stops no other's
                logger.exception("What the guest %s left for Telegram was not sent", guest_id)
