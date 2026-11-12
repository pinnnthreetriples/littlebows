import logging
from collections.abc import Iterable

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.types import BotCommand, BotCommandScopeChat, BotCommandScopeDefault

from shop_bot.config import Settings
from shop_bot.services.i18n import BASE, LANGS, mark, t, using

logger = logging.getLogger(__name__)

START_OVER = mark("🏠 Начать сначала")
BUY_VIDEOS = mark("🎬 Купить видео")  # the ordinary purchase, whatever the video widget does
CLIENT_COMMANDS = [
    BotCommand(command="start", description=START_OVER),
    BotCommand(command="buyvideos", description=BUY_VIDEOS),
]
ADMIN_COMMANDS = [*CLIENT_COMMANDS, BotCommand(command="admin", description="⚙️ Админка")]
START_WORDS = frozenset({"начать", "старт", "меню", "start", "/начать"})
_bot_username: dict[str, str] = {}
OTHER_LANGS = [lang for lang in LANGS if lang != BASE]


async def setup_commands(bot: Bot, config: Settings, added: Iterable[int] = ()) -> None:
    """The menus of the bot's commands; `added` are the admins added in the bot (not in .env)."""
    await bot.set_my_commands(CLIENT_COMMANDS, scope=BotCommandScopeDefault())
    for lang in OTHER_LANGS:  # Telegram shows the menu in the language of the user's app
        await bot.set_my_commands(_client(lang), scope=BotCommandScopeDefault(), language_code=lang)
    for admin_id in [*config.admin_ids, *sorted(set(added) - set(config.admin_ids))]:
        try:
            await _admin_commands(bot, admin_id)
        except TelegramAPIError as error:
            logger.warning("Admin commands for %s not set: %s", admin_id, error)


async def give_admin_commands(bot: Bot, admin_id: int) -> None:
    """The «⚙️ Админка» command for a newly added admin; Telegram's refusal is only logged."""
    try:
        await _admin_commands(bot, admin_id)
    except TelegramAPIError as error:
        logger.warning("Admin commands for %s not set: %s", admin_id, error)


async def take_admin_commands(bot: Bot, admin_id: int) -> None:
    """Back to the ordinary menu for a removed admin."""
    try:
        await bot.delete_my_commands(scope=BotCommandScopeChat(chat_id=admin_id))
        for lang in OTHER_LANGS:
            await bot.delete_my_commands(
                scope=BotCommandScopeChat(chat_id=admin_id), language_code=lang
            )
    except TelegramAPIError as error:
        logger.warning("Admin commands of %s not removed: %s", admin_id, error)


async def _admin_commands(bot: Bot, admin_id: int) -> None:
    """A chat's own menu beats the default one, so it needs every language as well."""
    scope = BotCommandScopeChat(chat_id=admin_id)
    await bot.set_my_commands(ADMIN_COMMANDS, scope=scope)
    for lang in OTHER_LANGS:
        await bot.set_my_commands(
            [*_client(lang), ADMIN_COMMANDS[-1]], scope=scope, language_code=lang
        )


def _client(lang: str) -> list[BotCommand]:
    with using(lang):
        return [
            BotCommand(command=c.command, description=t(c.description)) for c in CLIENT_COMMANDS
        ]


async def bot_username(bot: Bot) -> str:
    if "name" not in _bot_username:
        me = await bot.get_me()
        _bot_username["name"] = me.username or "your_bot"
    return _bot_username["name"]
