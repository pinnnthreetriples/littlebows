from collections.abc import Awaitable, Callable
from typing import Any

from aiogram import BaseMiddleware
from aiogram.types import TelegramObject, User
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import guess, using

Handler = Callable[[TelegramObject, dict[str, Any]], Awaitable[Any]]


class ContextMiddleware(BaseMiddleware):
    def __init__(self, sessionmaker: async_sessionmaker, config: Settings) -> None:
        self.sessionmaker = sessionmaker
        self.config = config

    async def __call__(self, handler: Handler, event: TelegramObject, data: dict[str, Any]) -> Any:
        user: User | None = data.get("event_from_user")
        user_id = user.id if user is not None else 0
        is_admin = user_id in self.config.admin_ids
        async with self.sessionmaker() as session:
            uow = Uow(session)
            editing = is_admin and await uow.settings.get_bool(f"edit_mode:{user_id}")
            data["uow"] = uow
            data["sessionmaker"] = self.sessionmaker
            data["is_admin"] = is_admin
            data["edit_mode"] = editing
            record = await uow.users.get(user_id) if user is not None else None
            lang = record.lang if record is not None else None
            with using(lang or guess(user.language_code if user is not None else None)):
                result = await handler(event, data)
            await uow.commit()
            return result
