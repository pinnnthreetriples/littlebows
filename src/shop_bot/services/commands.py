import logging

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.types import BotCommand, BotCommandScopeChat, BotCommandScopeDefault

from shop_bot.config import Settings
from shop_bot.services.i18n import BASE, LANGS, mark, t, using

logger = logging.getLogger(__name__)

START_OVER = mark("🏠 Начать сначала")
CLIENT_COMMANDS = [BotCommand(command="start", description=START_OVER)]
ADMIN_COMMANDS = [*CLIENT_COMMANDS, BotCommand(command="admin", description="⚙️ Админка")]
START_WORDS = frozenset({"начать", "старт", "меню", "start", "/начать"})
_bot_username: dict[str, str] = {}


async def setup_commands(bot: Bot, config: Settings) -> None:
    await bot.set_my_commands(CLIENT_COMMANDS, scope=BotCommandScopeDefault())
    for lang in LANGS:  # Telegram shows the menu in the language of the user's app
        if lang != BASE:
            with using(lang):
                start = [BotCommand(command="start", description=t(START_OVER))]
            await bot.set_my_commands(start, scope=BotCommandScopeDefault(), language_code=lang)
    for admin_id in sorted(config.admin_ids):
        try:
            await bot.set_my_commands(ADMIN_COMMANDS, scope=BotCommandScopeChat(chat_id=admin_id))
        except TelegramAPIError as error:
            logger.warning("Admin commands for %s not set: %s", admin_id, error)


async def bot_username(bot: Bot) -> str:
    if "name" not in _bot_username:
        me = await bot.get_me()
        _bot_username["name"] = me.username or "your_bot"
    return _bot_username["name"]
