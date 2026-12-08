import asyncio
from dataclasses import dataclass, field
from typing import Any

from aiogram.exceptions import TelegramAPIError
from aiogram.types import Message

from shop_bot.handlers.admin.common import (
    AdminInput,
    adm,
    finish_input,
    on_input,
    panel,
    section,
)
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import admins, stars_pool
from shop_bot.services.actions import normalize_url, valid_url
from shop_bot.services.errors import Notice
from shop_bot.services.games import editor
from shop_bot.services.render import BtnSpec, Rendered, Rows
from shop_bot.services.stars_bot import switch

# CryptoBot refuses an invoice living longer than 31 days (expires_in up to 2 678 400 s), or 0 s.
INVOICE_MINUTES_MAX = 31 * 24 * 60
# How long the panel waits for the Stars bot's name before showing it as unknown.
ME_SECONDS = 5


@dataclass(frozen=True)
class Option:
    key: str
    label: str
    kind: str
    choices: dict[str, str] = field(default_factory=dict)
    note: str = ""


OPTIONS = (
    Option("cryptobot_enabled", "Оплата через CryptoBot", "bool"),
    Option("heleket_enabled", "Оплата криптой через Heleket", "bool"),
    Option("stars_enabled", "Оплата звёздами (Telegram Stars)", "bool"),
    Option(
        "invoice_minutes",
        "Сколько минут действует счёт",
        "minutes",
        note=f"От 1 до {INVOICE_MINUTES_MAX} (31 день — предел CryptoBot).",
    ),
    Option(
        "bot_description",
        "Описание бота (до 512 символов)",
        "text",
        note="Его видят до нажатия Start.",
    ),
    Option(
        "bot_short_description",
        "Короткое описание (до 120 символов)",
        "text",
        note="Показывается в профиле бота.",
    ),
)
TEXT_LIMITS = {"bot_description": 512, "bot_short_description": 120}
BY_KEY = {o.key: o for o in OPTIONS}


def _show(option: Option, value: str) -> str:
    if option.kind == "bool":
        return "вкл" if value == "1" else "выкл"
    if option.choices:
        return option.choices.get(value, value)
    return value or "—"


GROUPS = {
    "pay": (
        "💳 Оплата",
        ("cryptobot_enabled", "heleket_enabled", "stars_enabled", "invoice_minutes"),
    ),
    "bot": ("🤖 Описание бота", ("bot_description", "bot_short_description")),
}
GROUP_OF = {key: group for group, (_, keys) in GROUPS.items() for key in keys}


async def _stars_username(ctx: Ctx) -> str | None:
    bot = ctx.stars_bot
    if bot is None:
        return None
    try:
        async with asyncio.timeout(ME_SECONDS):  # a silent Telegram must not freeze the panel
            return (await bot.me()).username
    except (TelegramAPIError, TimeoutError):
        return None


def _pay_info(ctx: Ctx, username: str | None) -> str:
    config = ctx.config
    token = "задан" if config.cryptobot_token is not None else "не задан (CRYPTOBOT_TOKEN в .env)"
    network = "тестовая" if "test" in config.cryptobot_api_base else "основная"
    if ctx.stars_bot is None:
        stars = "не подключён"
    elif username:
        stars = f"@{username}"
    else:
        stars = "подключён (Telegram не ответил, имя неизвестно)"
    keys = config.heleket_merchant_id and config.heleket_api_key
    heleket = "заданы" if keys else "не заданы (HELEKET_* в .env), оплата не работает"
    return (
        f"\nCryptoBot: токен {token}, сеть — {network}.\n"
        f"Heleket: ключи {heleket}.\n"
        f"Бот для оплаты звёздами: {stars}.\n"
        "Токены хранятся только на сервере и здесь не показываются."
    )


def _stars_rows(ctx: Ctx, username: str | None) -> Rows:
    label = "🔑 Сменить бота для звёзд" if ctx.stars_bot else "🔑 Подключить бота для звёзд"
    rows: Rows = []
    if admins.is_main(ctx.config, ctx.user_id):  # звёзды уходят на этого бота
        rows.append([cb(label, adm("settings", "stars_bot"))])
        rows.append([cb("🔄 Обойма ботов для звёзд", adm("starspool"))])
    if username:
        link = normalize_url(f"@{username}")
        rows.append([BtnSpec(text=f"➡️ Перейти в @{username}", url=link)])
    return rows


async def group_panel(ctx: Ctx, group: str, note: str = "") -> Rendered:
    title, keys = GROUPS[group]
    values = await ctx.uow.settings.all()
    rows: Rows = []
    for key in keys:
        o = BY_KEY[key]
        action = "toggle" if o.kind == "bool" else "edit"
        rows.append(
            [
                cb(
                    f"{o.label}: {_show(o, values.get(o.key, ''))}",
                    adm("settings", action, value=o.key),
                )
            ]
        )
    text = f"{note}{title}. Нажмите на строку, чтобы изменить."
    if group == "pay":
        username = await _stars_username(ctx)
        rows.extend(_stars_rows(ctx, username))
        text += _pay_info(ctx, username)
    rows.append([cb("⬅️ К настройкам", adm("settings"))])
    return panel(text, rows)


async def groups_panel(ctx: Ctx) -> Rendered:
    reminder = "вкл" if await ctx.uow.settings.get_bool(editor.REMINDER) else "выкл"
    rows: Rows = [
        [cb(title, adm("settings", value=key)) for key, (title, _) in GROUPS.items()],
        [cb(f"🔔 Напоминание об играх: {reminder} — в «🍀 Зона удачи»", adm("games"))],
        [cb("🎬 Видео", adm("videos"))],
        [cb("💾 Резервная копия", adm("backup"))],
    ]
    if admins.is_main(ctx.config, ctx.user_id):
        rows.append([cb("👮 Админы", adm("admins")), cb("☁️ Облако Mail.ru", adm("cloud"))])
    text = (
        "⚙️ Настройки.\n\n"
        f"🕒 Часовой пояс: {ctx.config.timezone} — по нему в 00:00 обновляется бесплатная попытка "
        "в играх. Он задаётся на сервере (TIMEZONE в .env).\n"
        "🔔 Напоминание о бесплатной попытке включается и выключается в «🍀 Зона удачи»."
    )
    return panel(text, rows)


@section("settings")
async def settings_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "stars_bot":
        return await _ask_stars_token(ctx)
    option = BY_KEY.get(data.value)
    if option is not None and data.action in {"toggle", "choice", "edit"}:
        return await _change(ctx, option, data)
    group = data.value if data.value in GROUPS else GROUP_OF.get(data.value)
    return await group_panel(ctx, group) if group else await groups_panel(ctx)


async def _change(ctx: Ctx, option: Option, data: AdmCb) -> Rendered:
    if option.kind == "bool":
        current = await ctx.uow.settings.get_bool(option.key)
        await ctx.uow.settings.set(option.key, "0" if current else "1")
        return await group_panel(ctx, GROUP_OF[option.key])
    if data.action == "choice":
        await ctx.uow.settings.set(option.key, list(option.choices)[data.page - 1])
        return await group_panel(ctx, GROUP_OF[option.key])
    back = [[cb("⬅️ Назад", adm("settings", value=GROUP_OF[option.key]))]]
    if option.choices:
        rows = [
            [cb(label, adm("settings", "choice", page=i, value=option.key))]
            for i, label in enumerate(option.choices.values(), start=1)
        ]
        return panel(option.label, rows + back)
    await ctx.state.set_state(AdminInput.value)
    await ctx.put(admin_input={"kind": "setting", "key": option.key})
    current = _show(option, await ctx.uow.settings.get(option.key))
    return panel(
        f"{option.label}. Сейчас: {current}\n{option.note}\nПришлите новое значение.", back
    )


def _main_only(ctx: Ctx) -> None:
    if not admins.is_main(ctx.config, ctx.user_id):
        raise Notice("Бота для оплаты звёздами меняет только главный админ.")


async def _ask_stars_token(ctx: Ctx) -> Rendered:
    _main_only(ctx)
    await ctx.state.set_state(AdminInput.value)
    await ctx.put(admin_input={"kind": "stars_token"})
    text = (
        "🔑 Бот для оплаты звёздами.\n\n"
        "Создайте бота у @BotFather и пришлите его токен — строку вида 123456:ABC… "
        "Подойдёт и бот, у которого токен перевыпущен.\n\n"
        "• Бот включится сразу, перезапуск не нужен.\n"
        "• Сообщение с токеном я удалю из чата, в резервную копию токен не попадает.\n"
        "• Счета, которые выставил прежний бот, он принимает, пока они действуют."
    )
    return panel(text, [[cb("Отмена", adm("settings", value="pay"))]])


def _minutes(raw: str) -> str:
    if not raw.isdigit() or not 1 <= int(raw) <= INVOICE_MINUTES_MAX:
        raise Notice(f"Нужно целое число минут от 1 до {INVOICE_MINUTES_MAX} (31 день).")
    return str(int(raw))


PARSERS = {"minutes": _minutes}


def parse_option(option: Option, raw: str) -> str:
    raw = raw.strip()
    parser = PARSERS.get(option.kind)
    if parser is not None:
        return parser(raw)
    if option.kind == "url" and raw:
        raw = normalize_url(raw)
        if not valid_url(raw):
            raise Notice("Пришлите ссылку https://…, t.me/… или @username.")
    limit = TEXT_LIMITS.get(option.key)
    if limit and len(raw) > limit:
        raise Notice(f"Слишком длинно: {len(raw)} символов, можно {limit}.")
    return raw


@on_input("setting")
async def on_setting(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    option = BY_KEY[str(payload["key"])]
    value = parse_option(option, message.text or "")
    await ctx.uow.settings.set(option.key, value)
    if option.key == "bot_description":
        await ctx.bot.set_my_description(description=value)
    elif option.key == "bot_short_description":
        await ctx.bot.set_my_short_description(short_description=value)
    await finish_input(ctx)
    await show(message, await group_panel(ctx, GROUP_OF[option.key]), ctx.bot)


@on_input("stars_token")
async def on_stars_token(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    _main_only(ctx)
    token = (message.text or "").strip()
    warning = ""
    try:  # the token must not stay in the chat, right or wrong
        await message.delete()
    except TelegramAPIError:
        warning = "⚠️ Не удалось удалить сообщение с токеном: удалите его сами.\n\n"
    try:
        bot = await ctx.stars.open(token, shop=ctx.bot)
    except Notice as notice:
        raise Notice(f"{warning}{notice}") from notice
    try:
        await switch(ctx.uow, ctx.stars, bot)
    except Notice as notice:
        raise Notice(f"{warning}{notice}") from notice
    await stars_pool.remove(ctx.uow, bot.id)  # it takes payments now: no longer a spare
    await finish_input(ctx)
    note = f"✅ Бот для оплаты звёздами подключён.\n\n{warning}"
    await show(message, await group_panel(ctx, "pay", note), ctx.bot)
