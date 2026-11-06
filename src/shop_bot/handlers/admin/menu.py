from datetime import UTC, datetime, timedelta
from typing import Any

from aiogram import Router
from aiogram.types import CallbackQuery, Message

from shop_bot.handlers.admin.common import (
    SECTIONS,
    adm,
    attach_copy,
    finish_input,
    home,
    panel,
    section,
)
from shop_bot.handlers.context import Ctx, make_ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb, EditCb, NavCb
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import LANGS, current, using
from shop_bot.services.notices.rules import SCREEN_PREFIX
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered, Rows

MENU: tuple[tuple[tuple[str, str, str], ...], ...] = (
    (("📦 Товары", "products", ""), ("🧾 Заказы", "orders", "")),
    (("👥 Пользователи", "clients", ""), ("🎟 Промокоды", "crud", "promo")),
    (("📣 Рассылка", "broadcast", ""), ("📊 Статистика", "stats", "")),
    (("🎨 Тексты и кнопки", "screens", ""), ("⚙️ Настройки", "settings", "groups")),
    (("🔔 Уведомления", "notices", ""), ("💾 Резервная копия", "backup", "")),
    (("🎮 Игры", "games", ""), ("🎬 Видео", "videos", "")),
)


async def _toggle_edit(ctx: Ctx) -> None:
    key = f"edit_mode:{ctx.user_id}"
    ctx.edit_mode = not await ctx.uow.settings.get_bool(key)
    await ctx.uow.settings.set(key, "1" if ctx.edit_mode else "0")


async def summary(ctx: Ctx) -> str:
    today = datetime.now(UTC).replace(tzinfo=None) - timedelta(days=1)
    waiting = await ctx.uow.orders.count_status("pending")
    orders, revenue = await ctx.uow.stats.orders_since(today)
    lines = [
        "⚙️ Админка магазина",
        "",
        f"🧾 Ждут выдачи: {waiting}" + (" — откройте «Заказы»" if waiting else ""),
        f"🛒 За сутки: {orders} покупок на {usd(revenue)}",
        f"💰 Пополнения за сутки: {usd(await ctx.uow.stats.topups_since(today))}",
        f"👥 Пользователей: {await ctx.uow.stats.users_since(None)}, "
        f"из них купили: {await ctx.uow.stats.buyers()}",
        f"📦 Товаров в каталоге: {len(await ctx.uow.catalog.products())}",
    ]
    return "\n".join(lines)


@section("menu")
async def main_menu(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "edittoggle":
        await _toggle_edit(ctx)
    rows: Rows = [[cb(label, adm(sec, value=value)) for label, sec, value in row] for row in MENU]
    edit = "✏️ Правка прямо на экранах: вкл" if ctx.edit_mode else "✏️ Правка прямо на экранах: выкл"
    rows.append([cb(edit, adm("menu", "edittoggle"))])
    rows.append([cb("🏠 Открыть магазин", NavCb(key="main").pack(), "primary")])
    return panel(await summary(ctx), rows)


@section("screens")
async def screens_list(ctx: Ctx, data: AdmCb) -> Rendered:
    rows = [
        [cb(s.title or s.key, EditCb(action="hub", screen_id=s.id).pack())]
        for s in await ctx.uow.screens.all()
        if not s.key.startswith(SCREEN_PREFIX)  # edited from their notification's card
    ]
    rows.insert(0, [cb(f"🌐 Язык правки: {LANGS[current()]}", adm("editlang"), "primary")])
    rows.append([cb("⬅️ В админку", home())])
    text = (
        "Тексты и кнопки. Выберите экран — в нём меняются текст, картинка и каждая кнопка.\n"
        "Экраны идут в том порядке, как их проходит покупатель.\n"
        f"Тексты и надписи кнопок правятся на языке {LANGS[current()]}; цвета, иконки, "
        "картинки и действия — общие для всех языков."
    )
    return panel(text, rows)


@section("editlang")
async def edit_language(ctx: Ctx, data: AdmCb) -> Rendered:
    """The admin edits the language they view the shop in: switching here switches both."""
    if data.action == "set" and data.value in LANGS:
        user = await ctx.uow.users.get(ctx.user_id)
        if user is None:
            raise Notice("Сначала нажмите /start.")
        user.lang = data.value
        with using(data.value):
            return await screens_list(ctx, AdmCb(section="screens"))
    flags = [
        cb(name, adm("editlang", "set", value=code), "success" if code == current() else None)
        for code, name in LANGS.items()
    ]
    rows = [flags[i : i + 2] for i in range(0, len(flags), 2)]
    rows.append([cb("⬅️ К экранам", adm("screens"))])
    return panel("На каком языке править тексты и надписи кнопок?", rows)


async def on_admin(message: Message, **data: Any) -> None:
    ctx = make_ctx(message, data)
    await finish_input(ctx)
    screen = await main_menu(ctx, AdmCb(section="menu"))
    screen.fresh = True  # see _restart in user/start.py
    await show(message, screen, ctx.bot)


async def on_section(query: CallbackQuery, callback_data: AdmCb, **data: Any) -> None:
    ctx = make_ctx(query, data)
    await finish_input(ctx)
    handler = SECTIONS.get(callback_data.section)
    if handler is None:
        await query.answer("Раздел не найден.", show_alert=True)
        return
    try:
        screen = await handler(ctx, callback_data)
    except Notice as notice:
        await query.answer(str(notice), show_alert=True)
        return
    await show(query, screen, ctx.bot)
    await attach_copy(ctx)


def register(router: Router) -> None:
    router.callback_query.register(on_section, AdmCb.filter())
