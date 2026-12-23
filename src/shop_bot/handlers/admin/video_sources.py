"""«🎬 Видео › Каналы»: the one place that sets both source channels, and the stale-safe role swap."""

import hashlib
from typing import Any

from aiogram.types import Message

from shop_bot.handlers.admin.common import adm, finish_input, on_input, panel, section
from shop_bot.handlers.admin.game_ask import ask
from shop_bot.handlers.admin.video_channel_info import channel_info, channel_input
from shop_bot.handlers.admin.video_channels import channel_reference, inspect_channel, set_channel
from shop_bot.handlers.admin.video_premium import apply_channel, ask_channel, show_premium
from shop_bot.handlers.admin.video_sources_view import (
    clean_confirm,
    main_numbers,
    main_screen,
    overview,
    replace_confirm,
    route,
    starter_screen,
    videos_word,
)
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.video_starter import CHANNEL
from shop_bot.services import admin_journal
from shop_bot.services.channel_posts import CHANNEL_KEY, PREMIUM_CHANNEL
from shop_bot.services.errors import Notice
from shop_bot.services.render import Rendered


async def sources(ctx: Ctx) -> tuple[str, str]:
    return await ctx.uow.settings.get(CHANNEL_KEY), await ctx.uow.settings.get(CHANNEL)


def fingerprint(values: tuple[str, str]) -> str:
    return hashlib.sha256("\0".join(values).encode()).hexdigest()[:16]


async def card(ctx: Ctx, note: str = "") -> Rendered:
    return await overview(ctx, note)


async def swap_panel(ctx: Ctx) -> Rendered:
    values = await sources(ctx)
    if not all(values):
        raise Notice("Сначала подключите оба канала.")
    text = (
        f"🎬 Видео › Каналы › Обмен\n\n🔁 Поменять каналы местами?\n\nОсновной станет: {values[1]}\n"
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


PROMPTS = {
    "main_keep": (CHANNEL_KEY, "основного канала", "keep"),
    "main_replace": (CHANNEL_KEY, "нового основного канала", "replace"),
    "starter_change": (CHANNEL, "канала новичков", "keep"),
}


def channel_prompt(title: str, mode: str) -> str:
    text = (
        f"Перешлите сюда любой пост из {title} или пришлите его ID: -100… либо @username. "
        "Бот должен быть администратором канала."
    )
    if mode == "replace":
        return text + " Прежние видео уберутся только после вашего подтверждения."
    return (
        text
        + " 0 — отключить канал. При смене канала новичков подборка выключится; уже начатые сохранятся."
    )


async def replace_confirmation(ctx: Ctx, raw: str) -> Rendered:
    """Resolves the new main channel and shows what replacing it will do; nothing is saved yet."""
    chat = await inspect_channel(ctx, raw)
    if chat is None:
        raise Notice("Пришлите ID вида -100… или @username нового канала.")
    old, starter = await sources(ctx)
    new = str(chat.id)
    if new.removeprefix("-100") == old.removeprefix("-100"):
        raise Notice("Этот канал уже основной.")
    if new.removeprefix("-100") == starter.removeprefix("-100"):
        raise Notice("Для основного нужен канал, отличный от канала новичков.")
    premium = await ctx.uow.settings.get(PREMIUM_CHANNEL)
    if premium and new.removeprefix("-100") == premium.removeprefix("-100"):
        raise Notice("Для основного нужен канал, отличный от премиум-канала.")
    if await ctx.uow.video_channels.has_premium(new):
        raise Notice(
            "В этом канале уже есть премиум-видео: он не может быть основным. "
            "Премиум-видео остаются премиум; выберите другой канал."
        )
    own, other = await main_numbers(ctx, new)
    return replace_confirm(await channel_info(ctx, old), await channel_info(ctx, new), own, other)


async def clean_check(ctx: Ctx, value: str = "") -> tuple[str, int, int]:
    """The main channel and its (own, other) archive counts; refuses to leave nothing to sell."""
    main = await ctx.uow.settings.get(CHANNEL_KEY, fresh=True)
    if not main or (value and value != main):
        raise Notice("Основной канал изменился. Откройте «Каналы» заново.")
    own, other = await main_numbers(ctx, main)
    if not other:
        raise Notice("Видео других каналов в архиве нет.")
    if not own:
        raise Notice(
            "В основном канале бот пока не знает ни одного видео: если убрать остальные, "
            "выдавать будет нечего. Сначала добавьте видео в этот канал."
        )
    return main, own, other


async def clean_screen(ctx: Ctx) -> Rendered:
    main, own, other = await clean_check(ctx)
    return clean_confirm(await channel_info(ctx, main), own, other)


async def clean_apply(ctx: Ctx, value: str) -> Rendered:
    main, _, _ = await clean_check(ctx, value)
    removed = await ctx.uow.video_channels.retire_others(main)
    target = f"убраны видео других каналов: {removed}"
    admin_journal.note(ctx.uow, ctx.user_id, "archive", target)
    await ctx.uow.commit()  # the screen asks Telegram about the channels
    return await main_screen(ctx, f"✅ Из выдачи убрано: {videos_word(removed)}.\n\n")


async def replace_apply(ctx: Ctx, value: str) -> Rendered:
    await set_channel(ctx, value, CHANNEL_KEY)
    removed = await ctx.uow.video_channels.retire_others(value)
    await ctx.uow.commit()  # both changes at once, then the screen asks Telegram
    note = f"✅ Канал заменён. Из выдачи убрано: {videos_word(removed)}.\n\n"
    return await main_screen(ctx, note)


async def swap_apply(ctx: Ctx, value: str) -> Rendered:
    current = await sources(ctx)
    if value != fingerprint(current):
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
    target = "основной и для новичков поменялись местами"
    admin_journal.note(ctx.uow, ctx.user_id, "channel", target)
    await ctx.uow.commit()  # the screen asks Telegram about the channels
    return await card(ctx, "✅ Каналы поменялись местами.\n\n")


async def show_main(ctx: Ctx, _data: AdmCb) -> Rendered:
    return await main_screen(ctx)


async def show_starter(ctx: Ctx, _data: AdmCb) -> Rendered:
    return await starter_screen(ctx)


async def show_clean(ctx: Ctx, _data: AdmCb) -> Rendered:
    return await clean_screen(ctx)


async def show_swap(ctx: Ctx, _data: AdmCb) -> Rendered:
    return await swap_panel(ctx)


async def do_clean(ctx: Ctx, data: AdmCb) -> Rendered:
    return await clean_apply(ctx, data.value)


async def do_replace(ctx: Ctx, data: AdmCb) -> Rendered:
    return await replace_apply(ctx, data.value)


async def do_swap(ctx: Ctx, data: AdmCb) -> Rendered:
    return await swap_apply(ctx, data.value)


SCREENS = {
    "premium_channel": show_premium,
    "premium_change": ask_channel,
    "premium_apply": apply_channel,
    "main": show_main,
    "starter": show_starter,
    "main_clean": show_clean,
    "clean_apply": do_clean,
    "replace_apply": do_replace,
    "swap": show_swap,
    "apply": do_swap,
}


@section("video_sources")
async def sources_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action in PROMPTS:
        key, title, mode = PROMPTS[data.action]
        back = "main" if key == CHANNEL_KEY else "starter"
        prompt = channel_prompt(title, mode)
        return await ask(ctx, "video_source", prompt, route(back), key=key, mode=mode)
    if data.action in SCREENS:
        return await SCREENS[data.action](ctx, data)
    return await card(ctx)


@on_input("video_source")
async def on_value(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    raw = channel_input(message)
    if payload.get("mode") == "replace":
        screen = await replace_confirmation(ctx, raw)
        await finish_input(ctx)
        await show(message, screen, ctx)
        return
    await set_channel(ctx, raw, str(payload["key"]))
    await finish_input(ctx)
    await ctx.uow.commit()  # the screen asks Telegram about the channels
    await show(message, await card(ctx, "✅ Сохранено.\n\n"), ctx)
