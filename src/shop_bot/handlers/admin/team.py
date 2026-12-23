"""«👮 Админы»: who can open the panel. Only the main admin (the first ID of ADMIN_IDS) gets here:
they add admins by ID, @tag or a forwarded message, and remove the ones added in the bot."""

import logging
from typing import Any

from aiogram.exceptions import TelegramAPIError
from aiogram.types import Message, MessageOriginUser

from shop_bot.db.models.shop import User
from shop_bot.handlers.admin.common import adm, finish_input, on_input, panel, section
from shop_bot.handlers.admin.game_ask import ask
from shop_bot.handlers.admin.journal import journal_cb, journal_panel
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import admins
from shop_bot.services.commands import give_admin_commands, take_admin_commands
from shop_bot.services.errors import Notice
from shop_bot.services.render import Rendered, Rows

logger = logging.getLogger(__name__)
ADD_PROMPT = (
    "Кого сделать админом? Пришлите его ID или @тег либо перешлите сюда любое его сообщение. "
    "Он должен хотя бы раз нажать /start в боте. Админ может всё, кроме выплат, цен, "
    "способов оплаты, резервной копии и управления админами."
)


def team_cb(action: str = "list", user_id: int = 0) -> str:
    return adm("admins", action, user_id)


def _name(user: User | None, user_id: int) -> str:
    if user is None:
        return f"id {user_id}"
    tag = f"@{user.username}" if user.username else (user.first_name or "—")
    return f"{tag} ({user_id})"


async def list_panel(ctx: Ctx, note: str = "") -> Rendered:
    users = ctx.uow.users
    config = ctx.config
    main = config.main_admin_id
    lines = ["👮 Админы", "", f"Главный админ: {_name(await users.get(main or 0), main or 0)}"]
    others = [i for i in config.admin_ids if i != main]
    if others:
        lines.append("Из настроек сервера (.env): " + ", ".join(str(i) for i in others))
    added = await ctx.uow.admins.ids()
    lines.append(f"Добавлены в боте: {len(added)}" if added else "Добавленных в боте пока нет.")
    rows: Rows = [
        [cb("➕ Добавить админа", team_cb("add"), "success")],
        [cb("📒 Журнал", journal_cb())],
    ]
    for user_id in added:
        label = f"🗑 {_name(await users.get(user_id), user_id)}"
        rows.append([cb(label, team_cb("del", user_id))])
    if added:
        lines.append("Нажмите на добавленного админа, чтобы убрать его.")
    if note:
        lines += ["", note]
    return panel("\n".join(lines), rows)


async def _confirm(ctx: Ctx, user_id: int) -> Rendered:
    name = _name(await ctx.uow.users.get(user_id), user_id)
    rows: Rows = [
        [cb("🗑 Да, убрать", team_cb("delok", user_id), "danger")],
        [cb("⬅️ Нет, оставить", team_cb())],
    ]
    return panel(f"Убрать {name} из админов? Он потеряет доступ к админке.", rows)


@section("admins")
async def team_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "add":
        return await ask(ctx, "admin_add", ADD_PROMPT, team_cb())
    if data.action == "journal":
        return await journal_panel(ctx, data.page)
    if data.action == "del":
        return await _confirm(ctx, data.item_id)
    if data.action == "delok":
        await admins.remove(ctx.uow, ctx.config, ctx.user_id, data.item_id)
        await ctx.uow.commit()  # no SQLite lock is held through the calls to Telegram
        await take_admin_commands(ctx.bot, data.item_id)
        return await list_panel(ctx, "🗑 Админ убран: у него больше нет доступа к админке.")
    return await list_panel(ctx)


async def _target(ctx: Ctx, message: Message) -> User:
    """Who the admin meant: the sender of a forwarded message, or an ID or @tag."""
    origin = message.forward_origin
    if isinstance(origin, MessageOriginUser):
        user = await ctx.uow.users.get(origin.sender_user.id)
    elif origin is not None:
        raise Notice("Этот человек скрыл своё имя при пересылке: пришлите его ID или @тег.")
    else:
        user = await ctx.uow.users.find(message.text or "")
    if user is None:
        raise Notice("Не нашёл такого пользователя. Он должен хотя бы раз нажать /start.")
    return user


@on_input("admin_add")
async def on_add(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    user = await _target(ctx, message)
    await admins.add(ctx.uow, ctx.config, ctx.user_id, user.id)
    await ctx.uow.commit()  # no SQLite lock is held through the calls to Telegram
    await finish_input(ctx)
    await give_admin_commands(ctx.bot, user.id)
    try:
        await ctx.bot.send_message(user.id, "👮 Вас сделали админом. Откройте админку: /admin")
    except TelegramAPIError as error:
        logger.info("The new admin %s was not told: %s", user.id, error)
    note = f"✅ {_name(user, user.id)} теперь админ."
    await show(message, await list_panel(ctx, note), ctx)
