"""The person wrote or pressed something: the newbie's timed messages they were sent have done
their job and go (services/ping_cleanup.py; those sent before their ids were kept:
services/ping_legacy.py). Inside ContextMiddleware, on the shop bot only."""

import logging
from typing import Any

from aiogram import BaseMiddleware
from aiogram.types import CallbackQuery, Message, TelegramObject, User

from shop_bot.middlewares.context import Handler
from shop_bot.repos.uow import Uow
from shop_bot.services.ping_cleanup import clear
from shop_bot.services.ping_legacy import settle

logger = logging.getLogger(__name__)


def _pressed(event: TelegramObject) -> int | None:
    """The message whose button was pressed."""
    if isinstance(event, CallbackQuery) and event.message is not None:
        return event.message.message_id
    return None


def _from_private_chat(event: TelegramObject) -> bool:
    return isinstance(event, CallbackQuery) or (
        isinstance(event, Message) and event.chat.type == "private"
    )


async def _clean(uow: Uow, data: dict[str, Any], user_id: int, keep: int | None) -> bool:
    """False when the person has none: one look at the base, nothing else."""
    rows = await clear(uow, data["bot"], user_id, keep=keep)
    legacy = [row for row in rows if row.message_id is None]
    if legacy:
        await settle(uow, data["config"], user_id, legacy, keep)
    return bool(rows)


class PingCleanup(BaseMiddleware):
    async def __call__(self, handler: Handler, event: TelegramObject, data: dict[str, Any]) -> Any:
        user: User | None = data.get("event_from_user")
        uow: Uow | None = data.get("uow")
        if user is not None and uow is not None and _from_private_chat(event):
            try:
                if await _clean(uow, data, user.id, _pressed(event)):
                    await uow.commit()  # not held through the handler's work
            except Exception as error:  # the update is handled all the same
                logger.exception("Newbie messages of %s not cleared: %s", user.id, error)
                await uow.rollback()
        return await handler(event, data)
