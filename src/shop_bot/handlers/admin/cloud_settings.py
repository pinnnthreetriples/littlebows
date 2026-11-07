"""«☁️ Облако Mail.ru» in the settings: the account «Импорт из Облака» signs in with."""

from typing import Any

from aiogram.exceptions import TelegramAPIError
from aiogram.types import Message

from shop_bot.handlers.admin.common import AdminInput, adm, finish_input, on_input, panel, section
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import admins
from shop_bot.services.errors import Notice
from shop_bot.services.mailru_cloud import LOGIN_KEY, PASSWORD_KEY
from shop_bot.services.render import Rendered, Rows

LOGIN_MAX = 100
PASSWORD_MAX = 200
ASKS = {
    "login": (
        "👤 Логин Облака Mail.ru: полный адрес почты, например shop@mail.ru. "
        "Пришлите его сообщением."
    ),
    "password": (
        "🔑 Пароль для внешних приложений: его создают на id.mail.ru/security, а не основной "
        "пароль от почты. Пришлите его сообщением, я удалю сообщение из чата. "
        "В резервную копию пароль не попадает."
    ),
}


def _main_only(ctx: Ctx) -> None:
    if not admins.is_main(ctx.config, ctx.user_id):
        raise Notice("Аккаунт Облака меняет только главный админ.")


async def cloud_panel(ctx: Ctx, note: str = "") -> Rendered:
    login = (await ctx.uow.settings.get(LOGIN_KEY)).strip()
    password = (await ctx.uow.settings.get(PASSWORD_KEY)).strip()
    state = (
        "готово к импорту" if login and password else "импорт выключен: укажите и логин, и пароль"
    )
    text = (
        f"{note}☁️ Облако Mail.ru: аккаунт для «Импорт из Облака» в разделе «🎬 Видео».\n\n"
        f"👤 Логин: {login or 'не задан'}\n"
        f"🔑 Пароль приложения: {'задан' if password else 'не задан'}\n\n{state}.\n"
        "Пароль хранится только на сервере и здесь не показывается."
    )
    rows: Rows = [
        [
            cb("👤 Логин", adm("cloud", "ask", value="login")),
            cb("🔑 Пароль", adm("cloud", "ask", value="password")),
        ]
    ]
    if login or password:
        rows.append([cb("🗑 Отключить", adm("cloud", "clear"), "danger")])
    rows.append([cb("⬅️ К настройкам", adm("settings"))])
    return panel(text, rows)


@section("cloud")
async def cloud_section(ctx: Ctx, data: AdmCb) -> Rendered:
    _main_only(ctx)
    if data.action == "ask" and data.value in ASKS:
        await ctx.state.set_state(AdminInput.value)
        await ctx.put(admin_input={"kind": f"cloud_{data.value}"})
        return panel(ASKS[data.value], [[cb("Отмена", adm("cloud"))]])
    if data.action == "clear":
        await ctx.uow.settings.set(LOGIN_KEY, "")
        await ctx.uow.settings.set(PASSWORD_KEY, "")
        return await cloud_panel(ctx, "Аккаунт Облака отключён.\n\n")
    return await cloud_panel(ctx)


@on_input("cloud_login")
async def on_login(message: Message, ctx: Ctx, _payload: dict[str, Any]) -> None:
    _main_only(ctx)
    login = (message.text or "").strip()
    if "@" not in login or " " in login or len(login) > LOGIN_MAX:
        raise Notice("Нужен полный адрес почты, например shop@mail.ru.")
    await ctx.uow.settings.set(LOGIN_KEY, login)
    await finish_input(ctx)
    await show(message, await cloud_panel(ctx, "✅ Логин сохранён.\n\n"), ctx.bot)


@on_input("cloud_password")
async def on_password(message: Message, ctx: Ctx, _payload: dict[str, Any]) -> None:
    _main_only(ctx)
    password = (message.text or "").strip()
    warning = ""
    try:  # the password must not stay in the chat, right or wrong
        await message.delete()
    except TelegramAPIError:
        warning = "⚠️ Не удалось удалить сообщение с паролем: удалите его сами.\n\n"
    if not password or len(password) > PASSWORD_MAX:
        raise Notice(f"{warning}Пароль — от 1 до {PASSWORD_MAX} символов.")
    await ctx.uow.settings.set(PASSWORD_KEY, password)
    await finish_input(ctx)
    await show(message, await cloud_panel(ctx, f"✅ Пароль сохранён.\n\n{warning}"), ctx.bot)
