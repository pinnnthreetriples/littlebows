import hashlib
import json
import logging
import time
from collections.abc import Iterable

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.types import BotCommand, BotCommandScopeChat, BotCommandScopeDefault

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import BASE, LANGS, mark, t, using

logger = logging.getLogger(__name__)

MAIN_MENU = mark("🏠 Главное меню")
WEB_VERSION = mark("🌐 Веб-версия")
# A player has only the main menu: the site sends people into the bot, never back. The web
# version is for the admins, beside «⚙️ Админка».
CLIENT_COMMANDS = [BotCommand(command="start", description=MAIN_MENU)]
STAFF_COMMANDS = [
    BotCommand(command="web", description=WEB_VERSION),
    BotCommand(command="admin", description="⚙️ Админка"),
]
ADMIN_COMMANDS = [*CLIENT_COMMANDS, *STAFF_COMMANDS]
START_WORDS = frozenset({"начать", "старт", "меню", "start", "/начать"})
_bot_username: dict[str, str] = {}
OTHER_LANGS = [lang for lang in LANGS if lang != BASE]
# What the menus Telegram has were made of: a start sends them again only when it changes.
SENT = "bot_commands_digest"


async def setup_commands(bot: Bot, config: Settings, added: Iterable[int] = ()) -> bool:
    """The menus of the bot's commands; `added` are the admins added in the bot (not in .env).
    False when an admin's menu was refused."""
    await bot.set_my_commands(CLIENT_COMMANDS, scope=BotCommandScopeDefault())
    for lang in OTHER_LANGS:  # Telegram shows the menu in the language of the user's app
        await bot.set_my_commands(_client(lang), scope=BotCommandScopeDefault(), language_code=lang)
    complete = True
    for admin_id in _admins(config, added):
        try:
            await _admin_commands(bot, admin_id)
        except TelegramAPIError as error:
            logger.warning("Admin commands for %s not set: %s", admin_id, error)
            complete = False
    return complete


async def refresh_menus(bot: Bot, config: Settings, sessionmaker) -> None:
    """The menus at the start, sent only when they differ from the ones sent last time (a new
    text, admin or bot). It runs beside the bot: Telegram's slowness never holds the start, and
    its refusal is only logged (the menus stay as they were)."""
    started = time.perf_counter()
    try:
        async with sessionmaker() as session:
            uow = Uow(session)
            added = await uow.admins.ids()
            digest = _digest(bot.id, _admins(config, added))
            if await uow.settings.get(SENT) == digest:
                logger.info("Startup: command menus unchanged, not sent")
                return
        if await setup_commands(bot, config, added):
            async with sessionmaker() as session:
                await Uow(session).settings.set(SENT, digest)
                await session.commit()
        logger.info("Startup: command menus sent in %.1f s", time.perf_counter() - started)
    except Exception as exc:  # Telegram unreachable or refusing: the bot works with the old menus
        logger.exception("The command menus were not updated: %s", exc)


def _admins(config: Settings, added: Iterable[int]) -> list[int]:
    return [*config.admin_ids, *sorted(set(added) - set(config.admin_ids))]


def _digest(bot_id: int, admins: list[int]) -> str:
    menus = {lang: [c.model_dump() for c in _client(lang)] for lang in OTHER_LANGS}
    payload = {
        "bot": bot_id,
        "admins": admins,
        "client": [c.model_dump() for c in CLIENT_COMMANDS],
        "admin": [c.model_dump() for c in STAFF_COMMANDS],
        "menus": menus,
    }
    return hashlib.sha256(json.dumps(payload, ensure_ascii=False).encode()).hexdigest()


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
            _translated(lang, ADMIN_COMMANDS), scope=scope, language_code=lang
        )


def _translated(lang: str, commands: list[BotCommand]) -> list[BotCommand]:
    with using(lang):
        return [
            BotCommand(command=command.command, description=t(command.description))
            for command in commands
        ]


def _client(lang: str) -> list[BotCommand]:
    return _translated(lang, CLIENT_COMMANDS)


async def bot_username(bot: Bot) -> str:
    if "name" not in _bot_username:
        me = await bot.get_me()
        _bot_username["name"] = me.username or "your_bot"
    return _bot_username["name"]
