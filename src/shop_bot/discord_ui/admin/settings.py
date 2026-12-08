"""«⚙️ Настройки» in Discord: the payments, the bot's description, the Mail.ru cloud account.

The panel is the Telegram one (`handlers/admin/settings.py`, `cloud_settings.py`); a typed value
is a modal. The Telegram bot's description is pushed to Telegram when the bot is there. What is
only Telegram's (the bot that takes Stars) answers «в Telegram»."""

import logging

from aiogram.exceptions import TelegramAPIError

from shop_bot.discord_ui.admin.fit import finalize
from shop_bot.discord_ui.admin.forms import form
from shop_bot.discord_ui.admin.registry import asection
from shop_bot.discord_ui.admin.runtime import telegram_bot
from shop_bot.discord_ui.reply import Reply
from shop_bot.handlers.admin.cloud_settings import (
    LOGIN_MAX,
    PASSWORD_MAX,
    _main_only,
    cloud_panel,
)
from shop_bot.handlers.admin.common import SECTIONS, adm
from shop_bot.handlers.admin.settings import BY_KEY, GROUP_OF, group_panel, parse_option
from shop_bot.handlers.context import Ctx as TgCtx
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.errors import Notice as ServiceNotice
from shop_bot.services.mailru_cloud import LOGIN_KEY, PASSWORD_KEY
from shop_bot.services.render import Rendered

log = logging.getLogger(__name__)
STARS_ONLY = (adm("settings", "stars_bot"), adm("starspool"))

# `ask` of the Telegram section leaves a pending input: the modal asks for it.
asection("cloud")(SECTIONS["cloud"])


@asection("settings")
async def settings(tg: TgCtx, data: AdmCb) -> Reply:
    if data.action == "stars_bot":
        raise ServiceNotice("Бота для оплаты звёздами подключают в Telegram.")
    reply = await SECTIONS["settings"](tg, data)
    pending = await tg.get("admin_input")
    if pending and pending.get("kind") == "setting":  # the form shows what is set now
        option = BY_KEY[str(pending["key"])]
        shown = {"default": await tg.uow.settings.get(option.key), "title": option.label}
        await tg.put(admin_input={**pending, **shown})
    elif isinstance(reply, Rendered):  # the Stars bot is not a Discord matter
        reply.rows = [[b for b in row if b.callback not in STARS_ONLY] for row in reply.rows]
    return reply


async def _push(tg: TgCtx, key: str, value: str) -> str:
    """The bot's descriptions live in Telegram: what to tell when they could not be pushed."""
    bot = telegram_bot()
    if key not in ("bot_description", "bot_short_description"):
        return ""
    if bot is None:
        return "Сохранено, но в Telegram описание обновится, когда запустится Telegram-бот.\n\n"
    try:
        if key == "bot_description":
            await bot.set_my_description(description=value)
        else:
            await bot.set_my_short_description(short_description=value)
    except TelegramAPIError as error:
        log.warning("The description was saved but not pushed to Telegram: %s", error)
        return f"Сохранено, но Telegram не принял описание: {error.message}\n\n"
    return ""


@form("setting")
async def on_setting(tg: TgCtx, arg: int, text: str) -> Reply:
    option = list(BY_KEY.values())[arg]
    value = parse_option(option, text)
    await tg.uow.settings.set(option.key, value)
    note = await _push(tg, option.key, value)
    return finalize(await group_panel(tg, GROUP_OF[option.key], note))


@form("cloud_login")
async def on_cloud_login(tg: TgCtx, _arg: int, text: str) -> Reply:
    _main_only(tg)
    if "@" not in text or " " in text or len(text) > LOGIN_MAX:
        raise ServiceNotice("Нужен полный адрес почты, например shop@mail.ru.")
    await tg.uow.settings.set(LOGIN_KEY, text)
    return finalize(await cloud_panel(tg, "✅ Логин сохранён.\n\n"))


@form("cloud_password")
async def on_cloud_password(tg: TgCtx, _arg: int, text: str) -> Reply:
    _main_only(tg)
    if not text or len(text) > PASSWORD_MAX:
        raise ServiceNotice(f"Пароль — от 1 до {PASSWORD_MAX} символов.")
    await tg.uow.settings.set(PASSWORD_KEY, text)
    return finalize(await cloud_panel(tg, "✅ Пароль сохранён.\n\n"))
