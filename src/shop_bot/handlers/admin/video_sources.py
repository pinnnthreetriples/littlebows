"""Manage both source channels together, including an explicit, stale-safe role swap."""

import hashlib
from typing import Any

from aiogram.types import Message

from shop_bot.handlers.admin.common import adm, finish_input, on_input, panel, section
from shop_bot.handlers.admin.game_ask import ask
from shop_bot.handlers.admin.video_channels import channel_reference, inspect_channel, set_channel
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.video_starter import CHANNEL
from shop_bot.services.channel_posts import CHANNEL_KEY
from shop_bot.services.errors import Notice
from shop_bot.services.render import Rendered


async def sources(ctx: Ctx) -> tuple[str, str]:
    return await ctx.uow.settings.get(CHANNEL_KEY), await ctx.uow.settings.get(CHANNEL)


def fingerprint(values: tuple[str, str]) -> str:
    return hashlib.sha256("\0".join(values).encode()).hexdigest()[:16]


async def card(ctx: Ctx, note: str = "") -> Rendered:
    main, starter = await sources(ctx)
    text = (
        f"{note}📺 Каналы видео\n\nОсновной: {main or 'не выбран'}\n"
        f"Для новичков: {starter or 'не выбран'}\n\n"
        "Первые N видео — общая очередь покупок, выигрышей и подарков. "
        "Далее — обычный архив. Количество и порядок задаются в «Первые видео».\n\n"
        "При замене канала новичков его прежние видео сохраняются для начатых подборок "
        "и не переходят в обычную продажу. Чтобы продавать их из обычного архива, "
        "назначьте прежний канал основным. "
        "Для обмена ролями используйте «Поменять местами». "
        "Начатые подборки пользователей сохраняются."
    )
    rows = [
        [cb("📺 Основной канал", adm("video_sources", "main"))],
        [cb("🌱 Канал новичков", adm("video_sources", "starter"))],
        [cb("🔁 Поменять местами", adm("video_sources", "swap"))],
        [cb("🌱 Первые видео", adm("video_starter"))],
        [cb("⬅️ К видео", adm("videos"))],
    ]
    return panel(text, rows)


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
            f"Пришлите ID {title}: -100… или @username. Бот должен иметь доступ. "
            "0 — отключить захват новых постов. При смене канала новичков "
            "новая подборка выключится; уже начатые сохранятся."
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
    await set_channel(ctx, (message.text or "").strip(), str(payload["key"]))
    await finish_input(ctx)
    await ctx.uow.flush()
    await show(message, await card(ctx, "✅ Сохранено.\n\n"), ctx.bot)
