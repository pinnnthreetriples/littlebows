import logging

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.types import BotCommand, BotCommandScopeChat, BotCommandScopeDefault

from shop_bot.config import Settings

logger = logging.getLogger(__name__)

CLIENT_COMMANDS = [BotCommand(command="start", description="🏠 Начать сначала")]
ADMIN_COMMANDS = [*CLIENT_COMMANDS, BotCommand(command="admin", description="⚙️ Админка")]
START_WORDS = frozenset({"начать", "старт", "меню", "start", "/начать"})
_bot_username: dict[str, str] = {}


async def setup_commands(bot: Bot, config: Settings) -> None:
    await bot.set_my_commands(CLIENT_COMMANDS, scope=BotCommandScopeDefault())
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
