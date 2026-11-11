"""«⚙️ Админка»: the panel's main menu, one screen with the nine sections. Each section is a
module of its own (stats, videos, tariffs, games, promos, screens, broadcast, users, settings)."""

from typing import Any

from aiogram import Router
from aiogram.types import CallbackQuery, Message

from shop_bot.handlers.admin.common import (
    SECTIONS,
    adm,
    attach_copy,
    finish_input,
    panel,
    section,
)
from shop_bot.handlers.context import Ctx, make_ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb, NavCb
from shop_bot.services import admins
from shop_bot.services.errors import Notice
from shop_bot.services.render import Rendered, Rows

# (label, section) of the buttons, two to a row.
MENU: tuple[tuple[tuple[str, str], ...], ...] = (
    (("📊 Статистика", "stats"), ("🎬 Видео", "videos")),
    (("💎 Полный доступ", "tariffs"), ("🍀 Зона удачи", "games")),
    (("🏷 Промокоды", "promo"), ("🎨 Тексты и кнопки", "screens")),
    (("📣 Рассылка", "broadcast"), ("👥 Пользователи", "users")),
    (("💬 Поддержка", "support"), ("⚙️ Настройки", "settings")),
)


async def summary(ctx: Ctx) -> str:
    role = "главный админ" if admins.is_main(ctx.config, ctx.user_id) else "админ"
    return "\n".join(
        [
            f"⚙️ Админка магазина · вы — {role}",
            "",
            f"👥 Пользователей: {await ctx.uow.stats.users_since(None)}",
            f"🎬 Видео в архиве: {await ctx.uow.videos.count()}",
            "",
            "Выберите раздел.",
        ]
    )


@section("menu")
async def main_menu(ctx: Ctx, data: AdmCb) -> Rendered:
    rows: Rows = [[cb(label, adm(sec)) for label, sec in row] for row in MENU]
    waiting = await ctx.uow.support.count_waiting()
    for row in rows:
        for index, button in enumerate(row):
            if button.callback == adm("support"):
                row[index] = cb(f"💬 Поддержка · {waiting}", adm("support"))
    rows.append([cb("🏠 Открыть магазин", NavCb(key="main").pack(), "primary")])
    return panel(await summary(ctx), rows, top=True)


async def on_admin(message: Message, **data: Any) -> None:
    ctx = make_ctx(message, data)
    await finish_input(ctx)
    screen = await main_menu(ctx, AdmCb(section="menu"))
    screen.fresh = True  # see _restart in user/start.py
    await show(message, screen, ctx.bot)


async def on_section(query: CallbackQuery, callback_data: AdmCb, **data: Any) -> None:
    ctx = make_ctx(query, data)
    if callback_data.section == "support" and isinstance(query.message, Message):
        if query.message.chat.type != "private":
            await query.answer("Откройте поддержку в личном чате бота.", show_alert=True)
            return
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
    if callback_data.section == "support":
        from shop_bot.handlers.admin.support import after_show

        try:
            await after_show(ctx)
        except Notice as notice:
            await ctx.bot.send_message(ctx.user_id, str(notice))


def register(router: Router) -> None:
    router.callback_query.register(on_section, AdmCb.filter())
