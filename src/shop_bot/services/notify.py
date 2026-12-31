import logging
from contextlib import suppress

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from sqlalchemy.exc import SQLAlchemyError

from shop_bot.config import Settings
from shop_bot.keyboards.builder import to_markup
from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from shop_bot.services.i18n import BASE, t, using
from shop_bot.services.live_screen import notify
from shop_bot.services.render import Rows

logger = logging.getLogger(__name__)


async def who(uow: Uow, user_id: int) -> str:
    user = await uow.users.get(user_id)
    if user is not None and user.username:
        return f"@{user.username} (id {user_id})"
    return f"id {user_id}"


async def admin_targets(uow: Uow, config: Settings) -> list[int]:
    """Where admin notifications go: the admin chat when there is one, otherwise every admin."""
    if config.admin_chat_id:
        return [config.admin_chat_id]
    try:
        return await admins.all_ids(uow, config)
    except SQLAlchemyError:  # an alert about a broken database must not need the database
        logger.warning("The admins added in the bot could not be read; telling ADMIN_IDS only")
        return list(config.admin_ids)


async def to_admins(
    uow: Uow,
    bot: Bot,
    config: Settings,
    text: str,
    rows: Rows | None = None,
    *,
    others: str | None = None,
    replace: str | None = None,
) -> bool:
    """Commits before it sends, so call it with nothing of yours unfinished: the admins are told
    in turn, and no connection waits for Telegram's answers. With `others` the buttons are the
    main admin's: the rest read that line instead (a group of admins gets both, and a press of
    anybody else is refused there). False: nobody was told. What is said once and must not be lost
    goes through services/admin_alerts.py. With `replace` (a name of the kind of notice) the previous
    notice of that kind is deleted from each chat once the new one is there."""
    return (await attempt(uow, bot, config, text, rows, others, replace))[0]


async def attempt(
    uow: Uow,
    bot: Bot,
    config: Settings,
    text: str,
    rows: Rows | None,
    others: str | None,
    replace: str | None = None,
) -> tuple[bool, list[TelegramAPIError]]:
    """`to_admins`, and why some of them were not told."""
    targets = await admin_targets(uow, config)
    try:
        await uow.commit()
    except SQLAlchemyError as error:  # the alert may be about this very database
        logger.warning("The database failed before an admin notification: %s", error)
        with suppress(SQLAlchemyError):
            await uow.rollback()
    delivered = False
    failures: list[TelegramAPIError] = []
    for chat_id in targets:
        body, buttons = text, rows or []
        if others and chat_id != config.main_admin_id:
            body = f"{text}\n\n{others}"
            buttons = buttons if chat_id < 0 else []  # a group's id is negative
        try:
            sent = await bot.send_message(chat_id, body, reply_markup=to_markup(buttons))
            delivered = True
            if replace:
                await _replace_last(bot, replace, chat_id, sent.message_id)
        except TelegramAPIError as error:
            logger.warning("Admin notification to %s failed: %s", chat_id, error)
            failures.append(error)
    return delivered, failures


# The last notice of each kind in each chat (`to_admins(replace=...)`). Only in memory: after a
# restart the notices already in the chats simply stay.
_LAST: dict[tuple[str, int], int] = {}


async def _replace_last(bot: Bot, kind: str, chat_id: int, message_id: int) -> None:
    old = _LAST.get((kind, chat_id))
    _LAST[kind, chat_id] = message_id
    if old is not None and old != message_id:
        with suppress(TelegramAPIError):  # a notice older than 48 hours cannot be deleted
            await bot.delete_message(chat_id, old)


async def to_client(bot: Bot, uow: Uow, user_id: int, text: str, /, **values: object) -> bool:
    """`text` (Russian, with {values}) in the client's language, whoever caused the message.
    Commits before it sends, like `to_admins`. False: worth another try (live_screen.notify)."""
    user = await uow.users.get(user_id)
    await uow.commit()
    with using(user.lang if user is not None and user.lang else BASE):
        return await notify(bot, user_id, t(text, **values))
