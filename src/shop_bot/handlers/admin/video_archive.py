"""«🎬 Видео › Архив»: the links «🎬 Купить видео» sells, added, removed or imported in batches."""

import re
from typing import Any

from aiogram.types import Message

from shop_bot.handlers.admin.common import adm, on_input, panel, section
from shop_bot.handlers.admin.game_ask import ask
from shop_bot.handlers.admin.video_cloud import FOLDER_KEY
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_removal import VideoRemovalBlocked
from shop_bot.services.channel_posts import (
    ChannelVideo,
    extract_ranges,
    is_channel_video,
    parse_post,
    resolve_channel_urls,
)
from shop_bot.services.errors import Notice
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered, Rows

LINK = re.compile(r"https?://\S+")
FILE_MAX = 5 * 1024 * 1024  # a .txt of links; 5 MB is about 70 000 Mega links


def archive_cb(action: str = "list") -> str:
    return adm("video_archive", action)


async def _cloud_rows(ctx: Ctx) -> Rows:
    rows: Rows = [[cb("☁️ Импорт из Облака", adm("videos_cloud"), "success")]]
    folder = await ctx.uow.settings.get(FOLDER_KEY)
    if folder:
        rows.append([cb(f"🔄 Обновить: {folder[:30]}", adm("videos_cloud", "sync"))])
    return rows


async def archive_panel(ctx: Ctx) -> Rendered:
    orders, revenue = await ctx.uow.videos.sold()
    lines = [
        "🎬 Видео › Архив",
        "",
        "Каждое видео — ссылка (например, на файл в Mega или пост в канале Telegram); "
        "покупатель получает те, что ему ещё не выдавались.",
        "",
        f"📦 В архиве: {await ctx.uow.videos.count()}",
        f"📊 Продано: {orders} заказов на {usd(revenue)}",
        f"Старых постов для повторного импорта: {await ctx.uow.videos.uncached_posts()}. "
        "Перешлите их сюда через «➕ Добавить» для восстановления выдачи после сбоев.",
    ]
    folder = await ctx.uow.settings.get(FOLDER_KEY)
    if folder:
        lines.append(f"☁️ Папка Облака: {folder}")
    rows = [
        [cb("➕ Добавить", archive_cb("add"), "success"), cb("➖ Удалить", archive_cb("del"))],
        *await _cloud_rows(ctx),
        [cb("⬅️ Видео", adm("videos"))],
    ]
    return panel("\n".join(lines), rows)


async def _links_prompt(ctx: Ctx, kind: str) -> Rendered:
    verb = "добавить" if kind == "video_add" else "удалить"
    text = (
        f"Пришлите ссылки, которые нужно {verb}: сообщением (каждая ссылка — одно видео), "
        "диапазоном постов канала (например, https://t.me/c/12345/ 1-200), пересылкой постов "
        "из канала или .txt-файлом. Можно несколькими сообщениями подряд."
    )
    return await ask(ctx, kind, text, archive_cb())


@section("video_archive")
async def archive_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action in ("add", "del"):
        return await _links_prompt(ctx, "video_add" if data.action == "add" else "video_del")
    return await archive_panel(ctx)


def _forwarded_post(message: Message) -> str | None:
    origin = getattr(message, "forward_origin", None)
    if origin is not None and getattr(origin, "type", "") == "channel":
        chat = getattr(origin, "chat", None)
        msg_id = getattr(origin, "message_id", None)
        if chat and msg_id:
            num = str(chat.id).removeprefix("-100")
            return f"https://t.me/c/{num}/{msg_id}"
    forward_chat = getattr(message, "forward_from_chat", None)
    forward_id = getattr(message, "forward_from_message_id", None)
    if forward_chat and forward_id:
        num = str(forward_chat.id).removeprefix("-100")
        return f"https://t.me/c/{num}/{forward_id}"
    return None


async def _links(message: Message, ctx: Ctx, *, allow_unsupported: bool = False) -> list[str]:
    forwarded = _forwarded_post(message)
    if forwarded and is_channel_video(message):
        return await resolve_channel_urls(ctx.bot, [forwarded])
    text = message.text or message.caption or ""
    document = message.document
    if document is not None:
        if (document.file_size or 0) > FILE_MAX:
            raise Notice("Файл больше 5 МБ — разбейте его на части.")
        data = await ctx.bot.download(document)
        text = data.read().decode("utf-8", errors="ignore") if data else ""
    links: list[str] = []
    if forwarded:
        links.append(forwarded)
    ranges, remaining_text = extract_ranges(text)
    links.extend(ranges)
    links.extend(link[:512] for link in LINK.findall(remaining_text))
    if not links:
        raise Notice("Не нашёл ни одной ссылки http(s)://")
    return await resolve_channel_urls(ctx.bot, links, allow_unsupported=allow_unsupported)


@on_input("video_add")
async def on_add(message: Message, ctx: Ctx, _payload: dict[str, Any]) -> None:
    links = await _links(message, ctx)
    added = await ctx.uow.videos.add_links(links)
    await _cache_forwarded(message, ctx.uow)
    await ctx.uow.commit()
    note = f"Добавлено новых: {added} из {len(links)}, в архиве {await ctx.uow.videos.count()}."
    await _more(message, ctx, note)


async def _cache_forwarded(message: Message, uow: Uow) -> None:
    source = parse_post(_forwarded_post(message) or "")
    media = message.video or message.document
    if (
        source is None
        or not isinstance(source[0], int)
        or media is None
        or not is_channel_video(message)
    ):
        return
    origin = message.forward_origin
    username = origin.chat.username if origin and origin.type == "channel" else None
    await uow.videos.capture(
        ChannelVideo(
            source[0],
            source[1],
            username,
            media.file_id,
            media.file_unique_id,
            "video" if message.video else "document",
        )
    )


@on_input("video_del")
async def on_delete(message: Message, ctx: Ctx, _payload: dict[str, Any]) -> None:
    links = await _links(message, ctx, allow_unsupported=True)
    try:
        removed = await ctx.uow.videos.remove_links(links)
    except VideoRemovalBlocked as error:
        await ctx.uow.rollback()
        text = (
            "Удаление отменено целиком: видео нужны стартовым подборкам.\n"
            f"Во включённой подборке: {error.offer_videos}. "
            f"Покупателей с незавершёнными подборками: {error.buyers}.\n"
        )
        if error.offer_videos:
            text += "Выключите или измените общую подборку в «Видео › Новичкам». "
        if error.buyers:
            text += "Дождитесь завершения личных подборок покупателей. "
        raise Notice(text.strip()) from error
    await ctx.uow.commit()
    note = f"Удалено: {removed} из {len(links)}, в архиве {await ctx.uow.videos.count()}."
    await _more(message, ctx, note)


async def _more(message: Message, ctx: Ctx, note: str) -> None:
    """The input stays open: the admin sends the next batch or presses «Готово»."""
    screen = panel(f"{note}\nПришлите ещё или нажмите «Готово».", [[cb("✅ Готово", archive_cb())]])
    await show(message, screen, ctx.bot)
