from typing import Any

from aiogram.types import Message

from shop_bot.db.models.shop import User
from shop_bot.handlers.admin.common import (
    AdminInput,
    adm,
    finish_input,
    home,
    on_input,
    panel,
    section,
)
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb, nav_row
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.errors import Notice
from shop_bot.services.pagination import page_count
from shop_bot.services.render import BtnSpec, Rendered, Rows

FIND_PROMPT = "Пришлите ID пользователя или его @тег."
PER_PAGE = 10


async def client_panel(ctx: Ctx, user: User) -> Rendered:
    lines = [
        f"Пользователь {user.first_name or '—'}",
        f"ID: {user.id}",
        f"Тег: @{user.username}" if user.username else "Тег: —",
        f"Покупок: {await ctx.uow.orders.count_for(user.id)}",
        f"Пришёл: {user.source or '—'}, с нами с {user.created_at:%d.%m.%Y}",
    ]
    rows = [
        [BtnSpec("💬 Написать", url=f"tg://user?id={user.id}")],
        [cb("⬅️ К списку пользователей", adm("clients"))],
    ]
    return panel("\n".join(lines), rows)


async def _ask(ctx: Ctx, kind: str, prompt: str) -> Rendered:
    await ctx.state.set_state(AdminInput.value)
    await ctx.put(admin_input={"kind": kind})
    return panel(prompt, [[cb("Отмена", adm("clients"))]])


def _list_label(user: User, purchases: int) -> str:
    name = user.first_name or "—"
    tag = f" · @{user.username}" if user.username else ""
    return f"{name}{tag} · 🛒 {purchases}"


async def list_panel(ctx: Ctx, page_no: int) -> Rendered:
    total = await ctx.uow.stats.users_since(None)
    pages = page_count(total, PER_PAGE)
    page = min(max(page_no, 1), pages)
    users = await ctx.uow.users.newest(PER_PAGE, (page - 1) * PER_PAGE)
    purchases = await ctx.uow.orders.counts_for([u.id for u in users])
    rows: Rows = [[cb("🔎 Найти по ID или @тегу", adm("clients", "find"))]]
    rows += [
        [cb(_list_label(u, purchases.get(u.id, 0)), adm("clients", "item", u.id))] for u in users
    ]
    if pages > 1:
        prev_page = pages if page == 1 else page - 1
        next_page = 1 if page == pages else page + 1
        rows.append(
            nav_row(page, pages, adm("clients", page=prev_page), adm("clients", page=next_page))
        )
    rows.append([cb("⬅️ В админку", home())])
    text = (
        f"👥 Пользователи: {total} — все, кто хоть раз нажал /start. "
        f"Из них купили: {await ctx.uow.stats.buyers()}.\n"
        "В строке: имя · тег · 🛒 покупок. Новые сверху. "
        "Нажмите на пользователя, чтобы открыть его."
    )
    return panel(text if total else "👥 Пользователей пока нет.", rows)


@section("clients")
async def clients_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "list":
        return await list_panel(ctx, data.page)
    if data.action == "find":
        return await _ask(ctx, "client_find", FIND_PROMPT)
    user = await ctx.uow.users.get(data.item_id)
    if user is None:
        raise Notice("Пользователь не найден.")
    return await client_panel(ctx, user)


@on_input("client_find")
async def on_find(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    user = await ctx.uow.users.find(message.text or "")
    if user is None:
        raise Notice("Не нашёл такого пользователя. Он должен хотя бы раз нажать /start.")
    await finish_input(ctx)
    await show(message, await client_panel(ctx, user), ctx.bot)
