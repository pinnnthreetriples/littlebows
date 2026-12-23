from collections.abc import Awaitable, Callable
from typing import Any

from aiogram import BaseMiddleware
from aiogram.types import (
    CallbackQuery,
    Message,
    PreCheckoutQuery,
    TelegramObject,
    User,
    WidgetQuery,
)
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.day_visits import BOT, SITE
from shop_bot.repos.log import ADMIN
from shop_bot.repos.uow import Uow
from shop_bot.services import admins, day_visits
from shop_bot.services.i18n import edit_lang_key, guess, t, using
from shop_bot.services.web_scope import in_web
from shop_bot.services.widgets.answers import FORBIDDEN, code_answer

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


def _did(event: TelegramObject, user: User | None) -> int | None:
    """Whose own action the update is: they wrote to the bot, pressed a button or went to pay. None
    for what comes without a person's hand: a post of a channel, a block, a widget that loads, a
    notice of the bot's own or of a refund."""
    if user is None or user.is_bot:
        return None
    if isinstance(event, Message):
        own = event.chat.type == "private" and event.refunded_payment is None
        return user.id if own else None
    return user.id if isinstance(event, CallbackQuery | PreCheckoutQuery) else None


class ContextMiddleware(BaseMiddleware):
    def __init__(
        self, sessionmaker: async_sessionmaker, config: Settings, *, reachable: bool = False
    ) -> None:
        """`reachable`: an update of this bot proves its sender has not blocked the shop bot
        (true for the shop bot itself, not for the Stars bot)."""
        self.sessionmaker = sessionmaker
        self.config = config
        self.reachable = reachable

    async def __call__(self, handler: Handler, event: TelegramObject, data: dict[str, Any]) -> Any:
        user: User | None = data.get("event_from_user")
        user_id = user.id if user is not None else 0
        async with self.sessionmaker() as session:
            uow = Uow(session)
            # The web chat is a shop window: an admin sees it as a buyer does (webchat/).
            web = in_web()
            is_admin = not web and await admins.is_admin(uow, self.config, user_id)
            mode, edit_lang = f"edit_mode:{user_id}", edit_lang_key(user_id)
            own = await uow.settings.many([mode, edit_lang]) if is_admin else {}  # one read
            editing = own.get(mode) == "1"
            ADMIN.set(user_id if is_admin else None)
            data["uow"] = uow
            data["sessionmaker"] = self.sessionmaker
            data["is_admin"] = is_admin
            data["edit_mode"] = editing
            record = await uow.users.get(user_id) if user is not None else None
            if self.reachable and not web and record is not None and record.blocked:
                uow.users.reached(record)  # they are back: their parked videos go out now
                await uow.commit()
            lang = record.lang if record is not None else None
            if is_admin:  # «🌐 Язык правки» wins for the admin's own screens, not for notices
                lang = own[edit_lang] or lang
            with using(lang or guess(user.language_code if user is not None else None)):
                if record is not None and record.banned and not is_admin:
                    if not _settles_payment(event):
                        await uow.commit()  # no connection is held while Telegram answers
                        await _refuse(event)
                        return code_answer(FORBIDDEN) if isinstance(event, WidgetQuery) else None
                result = await handler(event, data)
            await uow.commit()
        person = _did(event, user)
        if person is not None:  # after the handler: /start is what adds a new person
            place = SITE if web else BOT
            day_visits.came(self.sessionmaker, self.config.tz, person, place)
        return result
