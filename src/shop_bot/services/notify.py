import logging

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from sqlalchemy.exc import SQLAlchemyError

from shop_bot.config import Settings
from shop_bot.keyboards.builder import cb, to_markup
from shop_bot.keyboards.callbacks import NavCb
from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from shop_bot.services.i18n import BASE, t, using
from shop_bot.services.identity import is_discord
from shop_bot.services.live_screen import MENU_BUTTON, notify
from shop_bot.services.messenger import MessengerError, send_screen
from shop_bot.services.render import Rendered, Rows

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
    uow: Uow, bot: Bot, config: Settings, text: str, rows: Rows | None = None
) -> bool:
    delivered = False
    for chat_id in await admin_targets(uow, config):
        try:
            await bot.send_message(chat_id, text, reply_markup=to_markup(rows or []))
            delivered = True
        except TelegramAPIError as error:
            logger.warning("Admin notification to %s failed: %s", chat_id, error)
    return delivered


async def to_client(bot: Bot, uow: Uow, user_id: int, text: str, /, **values: object) -> bool:
    """`text` (Russian, with {values}) in the client's language, whoever caused the message."""
    user = await uow.users.get(user_id)
    with using(user.lang if user is not None and user.lang else BASE):
        if is_discord(user_id):
            return await _to_discord_client(bot, user_id, t(text, **values))
        return await notify(bot, user_id, t(text, **values))


async def _to_discord_client(bot: Bot, user_id: int, text: str) -> bool:
    menu = [[cb(t(MENU_BUTTON), NavCb(key="main").pack())]]
    try:
        await send_screen(bot, user_id, Rendered(text=text, rows=menu))
    except MessengerError as error:
        logger.info("Discord user %s unreachable: %s", user_id, error)
        return False
    return True
