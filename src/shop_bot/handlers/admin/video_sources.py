"""Manage both source channels together, including an explicit, stale-safe role swap."""

import hashlib
from typing import Any

from aiogram.types import Message

from shop_bot.handlers.admin.common import adm, finish_input, on_input, panel, section
from shop_bot.handlers.admin.game_ask import ask
from shop_bot.handlers.admin.video_channel_info import channel_info, channel_input
from shop_bot.handlers.admin.video_channels import channel_reference, inspect_channel, set_channel
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.video_starter import CHANNEL, COUNT, ENABLED
from shop_bot.services.channel_posts import CHANNEL_KEY
from shop_bot.services.errors import Notice
from shop_bot.services.render import Rendered
from shop_bot.services.video_starter_scan import has_file


async def sources(ctx: Ctx) -> tuple[str, str]:
    return await ctx.uow.settings.get(CHANNEL_KEY), await ctx.uow.settings.get(CHANNEL)


def fingerprint(values: tuple[str, str]) -> str:
    return hashlib.sha256("\0".join(values).encode()).hexdigest()[:16]


async def card(ctx: Ctx, note: str = "") -> Rendered:
    main, starter = await sources(ctx)
    main_info, starter_info = await channel_info(ctx, main), await channel_info(ctx, starter)
    inventory = await ctx.uow.video_starter.inventory()
    ready = sum(1 for v in inventory if v.active and has_file(v))
    enabled = await ctx.uow.settings.get_bool(ENABLED)
    count = await ctx.uow.settings.get_int(COUNT)
    lines = [
        f"{note}📺 Каналы видео",
        "",
        "1️⃣ Основной канал — обычная продажа",
        f"📺 {main_info.name}",
        *filter(None, [main_info.access]),
        f"📦 Видео в архиве: {await ctx.uow.videos.count()}",
        "",
        "2️⃣ Канал новичков — первые покупки",
        f"📺 {starter_info.name}",
        *filter(None, [starter_info.access]),
        f"🌱 Видео в канале: {len(inventory)} · готовы к выдаче: {ready}",
        f"Первых видео новичку: {count} · подборка {'включена' if enabled else 'выключена'}",
        "",
        "Первые N видео — общая очередь покупок, выигрышей и подарков, дальше — обычный "
        "архив. При замене канала новичков его прежние видео сохраняются для начатых "
        "подборок и не уходят в обычную продажу; чтобы продавать их, назначьте прежний "
        "канал основным. «Поменять местами» делает это за один шаг.",
    ]
    rows = [
        [
            cb(
                "✏️ Изменить основной" if main else "➕ Подключить основной",
                adm("video_sources", "main"),
            )
        ],
        [
            cb(
                "✏️ Изменить новичков" if starter else "➕ Подключить новичков",
                adm("video_sources", "starter"),
            )
        ],
        [cb("🔁 Поменять местами", adm("video_sources", "swap"))],
        [cb("🌱 Настроить первые видео", adm("video_starter"))],
        [cb("⬅️ К видео", adm("videos"))],
    ]
    return panel("\n".join(lines), rows)


async def swap_panel(ctx: Ctx) -> Rendered:
    values = await sources(ctx)
    if not all(values):
        raise Notice("Сначала подключите оба канала.")
    text = (
        f"🔁 Поменять каналы местами?\n\nОсновной станет: {values[1]}\n"
        f"Канал новичков станет: {values[0]}\n\n"
        "Новая стартовая подборка выключится: задайте порядок видео нового канала "
        "и включите её. Уже начатые подборки сохранятся; "
        "история файлов сохранится. Повторы основного архива — только после исчерпания новых видео."
    )
    return panel(
        text,
        [
            [cb("✅ Поменять местами", adm("video_sources", "apply", value=fingerprint(values)))],
            [cb("Отмена", adm("video_sources"))],
        ],
    )


@section("video_sources")
async def sources_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action in ("main", "starter"):
        key = CHANNEL_KEY if data.action == "main" else CHANNEL
        title = "основного канала" if data.action == "main" else "канала новичков"
        prompt = (
            f"Перешлите сюда любой пост из {title} или пришлите его ID: -100… либо @username. "
            "Бот должен быть администратором канала. 0 — отключить захват новых постов. "
            "При смене канала новичков подборка выключится; уже начатые сохранятся."
        )
        return await ask(ctx, "video_source", prompt, adm("video_sources"), key=key)
    if data.action == "swap":
        return await swap_panel(ctx)
    if data.action == "apply":
        current = await sources(ctx)
        if data.value != fingerprint(current):
            raise Notice("Каналы изменились. Откройте обмен заново и проверьте настройки.")
        chats = (await inspect_channel(ctx, current[0]), await inspect_channel(ctx, current[1]))
        first, second = (
            channel_reference(current[0], chats[0]),
            channel_reference(current[1], chats[1]),
        )
        if not await ctx.uow.video_channels.swap(
            current, (first[0], second[0]), usernames=(first[1], second[1])
        ):
            raise Notice("Каналы изменились или совпадают. Откройте обмен заново.")
        await ctx.uow.flush()
        return await card(ctx, "✅ Каналы поменялись местами.\n\n")
    return await card(ctx)


@on_input("video_source")
async def on_value(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    await set_channel(ctx, channel_input(message), str(payload["key"]))
    await finish_input(ctx)
    await ctx.uow.flush()
    await show(message, await card(ctx, "✅ Сохранено.\n\n"), ctx.bot)
