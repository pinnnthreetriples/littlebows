"""«⚙️ Админка»: the panel's main menu, one screen with the nine sections. Each section is a
module of its own (stats, videos, tariffs, games, promos, screens, broadcast, users, settings)."""

from datetime import UTC, datetime
from typing import Any

from aiogram import Router
from aiogram.types import CallbackQuery, Message

from shop_bot.handlers.admin.common import (
    SECTIONS,
    adm,
    attach_copy,
    panel,
    section,
)
from shop_bot.handlers.admin.stats import counted
from shop_bot.handlers.context import Ctx, finish_input, make_ctx
from shop_bot.handlers.ui import refuse, show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb, NavCb
from shop_bot.repos.video_starter import CHANNEL
from shop_bot.services import admin_journal, admins, main_only
from shop_bot.services.errors import Notice
from shop_bot.services.render import Rendered, Rows

# (label, section) of the buttons, two to a row.
MENU: tuple[tuple[tuple[str, str], ...], ...] = (
    (("📊 Статистика", "stats"), ("🎬 Видео", "videos")),
    (("💎 Полный доступ", "tariffs"), ("🍀 Зона удачи", "games")),
    (("🏷 Промокоды", "promo"), ("🎨 Тексты и кнопки", "screens")),
    (("📣 Рассылка", "broadcast"), ("👥 Пользователи", "users")),
    (("⚙️ Настройки", "settings"),),
)


async def starter_line(ctx: Ctx) -> list[str]:
    """The beginners' videos are counted apart from the archive, once a channel is connected."""
    if not await ctx.uow.settings.get(CHANNEL):
        return []
    ready = [v for v in await ctx.uow.video_starter.inventory() if v.active]
    return [f"🎞 Видео для новичков: {len(ready)}"]


async def premium_line(ctx: Ctx) -> list[str]:
    """Premium videos are counted apart from the archive, once there is one."""
    count = await ctx.uow.videos.premium_count()
    return [f"💎 Премиум-видео: {count}"] if count else []


async def summary(ctx: Ctx) -> str:
    role = "главный админ" if admins.is_main(ctx.config, ctx.user_id) else "админ"
    everyone = await counted(ctx, "all", datetime.now(UTC))  # as «📊 Статистика» counts them
    return "\n".join(
        [
            f"⚙️ Админка магазина · вы — {role}",
            "",
            f"👥 Пользователей: {await ctx.uow.stats.users_in(everyone)}",
            f"🎬 Видео в архиве: {await ctx.uow.videos.count()}",
            *await starter_line(ctx),
            *await premium_line(ctx),
            "",
            "Выберите раздел.",
        ]
    )


@section("menu")
async def main_menu(ctx: Ctx, data: AdmCb) -> Rendered:
    rows: Rows = [[cb(label, adm(sec)) for label, sec in row] for row in MENU]
    if admins.is_main(ctx.config, ctx.user_id):
        rows[-1].append(cb("🤝 Сотрудники", adm("staff")))
    rows.append([cb("🏠 Открыть магазин", NavCb(key="main").pack(), "primary")])
    return panel(await summary(ctx), rows, top=True)


async def on_admin(message: Message, **data: Any) -> None:
    ctx = make_ctx(message, data)
    await finish_input(ctx)
    screen = await main_menu(ctx, AdmCb(section="menu"))
    screen.fresh = True  # see _restart in user/start.py
    await show(message, screen, ctx)


async def on_section(query: CallbackQuery, callback_data: AdmCb, **data: Any) -> None:
    ctx = make_ctx(query, data)
    await finish_input(ctx)
    handler = SECTIONS.get(callback_data.section)
    if handler is None:
        await query.answer("Раздел не найден.", show_alert=True)
        return
    admin_journal.watch(ctx.uow, ctx.user_id)
    try:
        main_only.require(ctx.config, ctx.user_id, main_only.of_press(callback_data))
        screen = await handler(ctx, callback_data)
    except Notice as notice:
        await refuse(query, ctx, notice)
        return
    await show(query, screen, ctx)
    await attach_copy(ctx)


def register(router: Router) -> None:
    router.callback_query.register(on_section, AdmCb.filter())
