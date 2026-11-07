from collections.abc import Awaitable, Callable
from typing import Any

from aiogram import BaseMiddleware
from aiogram.types import CallbackQuery, Message, PreCheckoutQuery, TelegramObject, User
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.middlewares.captcha import gate
from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from shop_bot.services.i18n import guess, t, using

Handler = Callable[[TelegramObject, dict[str, Any]], Awaitable[Any]]


async def _refuse(event: TelegramObject) -> None:
    """The answer a blocked user gets: «Доступ закрыт», in the form their update allows."""
    if isinstance(event, CallbackQuery):
        await event.answer(t(admins.BLOCKED), show_alert=True)
    elif isinstance(event, PreCheckoutQuery):
        await event.answer(ok=False, error_message=t(admins.BLOCKED))
    elif isinstance(event, Message):
        await event.answer(t(admins.BLOCKED))


def _settles_payment(event: TelegramObject) -> bool:
    """Stars already paid are always recorded, and stars Telegram took back are always
    reported, whoever the payer is now: a banned buyer's refund must still close the invoice."""
    return isinstance(event, Message) and (
        event.successful_payment is not None or event.refunded_payment is not None
    )


class ContextMiddleware(BaseMiddleware):
    def __init__(
        self, sessionmaker: async_sessionmaker, config: Settings, *, captcha: bool = False
    ) -> None:
        self.sessionmaker = sessionmaker
        self.config = config
        self.captcha = captcha

    async def __call__(self, handler: Handler, event: TelegramObject, data: dict[str, Any]) -> Any:
        user: User | None = data.get("event_from_user")
        user_id = user.id if user is not None else 0
        async with self.sessionmaker() as session:
            uow = Uow(session)
            is_admin = await admins.is_admin(uow, self.config, user_id)
            editing = is_admin and await uow.settings.get_bool(f"edit_mode:{user_id}")
            data["uow"] = uow
            data["sessionmaker"] = self.sessionmaker
            data["is_admin"] = is_admin
            data["edit_mode"] = editing
            record = await uow.users.get(user_id) if user is not None else None
            lang = record.lang if record is not None else None
            with using(lang or guess(user.language_code if user is not None else None)):
                if record is not None and record.banned and not is_admin:
                    if not _settles_payment(event):
                        await _refuse(event)
                        return None
                if (
                    self.captcha
                    and user is not None
                    and not is_admin
                    and not _settles_payment(event)
                ):
                    if record is None or not record.captcha_verified:
                        await gate(event, data, user)
                        return None
                result = await handler(event, data)
            await uow.commit()
            return result
