"""«🎬 Видео»: the archive of links «🎬 Купить видео» sells, the price and the counts."""

import re
from typing import Any

from aiogram.types import Message

from shop_bot.handlers.admin.common import adm, finish_input, on_input, panel, section
from shop_bot.handlers.admin.game_ask import ask, parse_price
from shop_bot.handlers.admin.video_channels import set_channel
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
from shop_bot.services.pricing import parse_amounts, usd
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.videos import terms

LINK = re.compile(r"https?://\S+")
COUNT_MAX = 10_000
STARS_MAX = 100_000
FILE_MAX = 5 * 1024 * 1024  # a .txt of links; 5 MB is about 70 000 Mega links
# Setting -> the question the admin answers with its new value.
ASKS = {
    "video_price_cents": "Цена одного видео в долларах (для оплаты CryptoBot), например 1, 0.5 или 2,50.",
    "video_price_stars": f"Цена одного видео в звёздах Telegram, целое число от 1 до {STARS_MAX}, например 80.",
    "video_options": "Количество на кнопках через запятую, например: 1, 5. Кнопки идут по две в ряд.",
    "video_min": f"Наименьшее «Своё количество», от 1 до {COUNT_MAX}.",
    "video_max": f"Наибольшее «Своё количество», от 1 до {COUNT_MAX}.",
    "video_channel_id": "Пришлите ID канала вида -1001234567890 или его @username. "
    "Бот должен иметь доступ к каналу. 0 — выключить автозахват.",
}


def videos_cb(action: str = "list", value: str = "") -> str:
    return adm("videos", action, value=value)


async def _cloud_rows(ctx: Ctx) -> Rows:
    rows: Rows = [[cb("☁️ Импорт из Облака", adm("videos_cloud"), "success")]]
    folder = await ctx.uow.settings.get(FOLDER_KEY)
    if folder:
        rows.append([cb(f"🔄 Обновить: {folder[:30]}", adm("videos_cloud", "sync"))])
    return rows


async def card_panel(ctx: Ctx) -> Rendered:
    current = await terms(ctx.uow)
    orders, revenue = await ctx.uow.videos.sold()
    options = ", ".join(map(str, current.options)) or "нет"
    text = "\n".join(
        [
            "🎬 Видео — раздел «🎬 Купить видео». Каждое видео — ссылка (например, на файл в Mega "
            "или пост в канале Telegram); покупатель получает те, что ему ещё не выдавались.",
            "",
            f"📦 В архиве: {await ctx.uow.videos.count()}",
            f"📺 Канал: {await ctx.uow.settings.get('video_channel_id') or 'не выбран'}",
            f"Старых постов для повторного импорта: {await ctx.uow.videos.uncached_posts()}. "
            "Перешлите их сюда через «Добавить ссылки» для восстановления выдачи после сбоев.",
            f"💲 Цена за видео: {usd(current.price_cents)} (CryptoBot)",
            f"⭐ Цена за видео: {current.price_stars} (звёзды Telegram)",
            f"🔢 Кнопки: {options}",
            f"✍️ Своё количество: от {current.minimum} до {current.maximum}",
            f"📊 Продано: {orders} заказов на {usd(revenue)}",
        ]
    )
    rows = [
        [cb("➕ Добавить ссылки", videos_cb("add"), "success"), cb("➖ Удалить", videos_cb("del"))],
        *await _cloud_rows(ctx),
        [cb("🌱 Первые видео", adm("video_starter")), cb("📺 Оба канала", adm("video_sources"))],
        [
            cb("📺 Канал", videos_cb("set", "video_channel_id")),
            cb("🚚 Доставка", adm("video_delivery")),
        ],
        [
            cb(f"💲 Цена: {usd(current.price_cents)}", videos_cb("set", "video_price_cents")),
            cb(f"⭐ Цена: {current.price_stars}", videos_cb("set", "video_price_stars")),
        ],
        [cb(f"🔢 Кнопки: {options}", videos_cb("set", "video_options"))],
        [
            cb(f"⬇️ Минимум: {current.minimum}", videos_cb("set", "video_min")),
            cb(f"⬆️ Максимум: {current.maximum}", videos_cb("set", "video_max")),
        ],
    ]
    return panel(text, rows)


async def _links_prompt(ctx: Ctx, kind: str) -> Rendered:
    verb = "добавить" if kind == "video_add" else "удалить"
    text = (
        f"Пришлите ссылки, которые нужно {verb}: сообщением (каждая ссылка — одно видео), "
        "диапазоном постов канала (например, https://t.me/c/12345/ 1-200), пересылкой постов "
        "из канала или .txt-файлом. Можно несколькими сообщениями подряд."
    )
    return await ask(ctx, kind, text, videos_cb())


@section("videos")
async def videos_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action in ("add", "del"):
        return await _links_prompt(ctx, "video_add" if data.action == "add" else "video_del")
    if data.action == "set" and data.value in ASKS:
        return await ask(ctx, "video_setting", ASKS[data.value], videos_cb(), key=data.value)
    return await card_panel(ctx)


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
            text += "Выключите или измените общую подборку в «Первые видео». "
        if error.buyers:
            text += "Дождитесь завершения личных подборок покупателей. "
        raise Notice(text.strip()) from error
    await ctx.uow.commit()
    note = f"Удалено: {removed} из {len(links)}, в архиве {await ctx.uow.videos.count()}."
    await _more(message, ctx, note)


async def _more(message: Message, ctx: Ctx, note: str) -> None:
    """The input stays open: the admin sends the next batch or presses «Готово»."""
    screen = panel(f"{note}\nПришлите ещё или нажмите «Готово».", [[cb("✅ Готово", videos_cb())]])
    await show(message, screen, ctx.bot)


def _count(raw: str) -> int:
    if not raw.isdigit() or not 1 <= int(raw) <= COUNT_MAX:
        raise Notice(f"Нужно целое число от 1 до {COUNT_MAX}.")
    return int(raw)


async def _parse(ctx: Ctx, key: str, raw: str) -> str:
    if key == "video_price_cents":
        return str(parse_price(raw))
    if key == "video_price_stars":
        if not raw.isdigit() or not 1 <= int(raw) <= STARS_MAX:
            raise Notice(f"Нужно целое число звёзд от 1 до {STARS_MAX}.")
        return str(int(raw))
    if key == "video_options":
        try:
            options = parse_amounts(raw)
        except ValueError as error:
            raise Notice(str(error)) from error
        return ",".join(str(_count(str(n))) for n in options)
    value = _count(raw)
    current = await terms(ctx.uow)
    if key == "video_min" and value > current.maximum:
        raise Notice(f"Минимум не может быть больше максимума ({current.maximum}).")
    if key == "video_max" and value < current.minimum:
        raise Notice(f"Максимум не может быть меньше минимума ({current.minimum}).")
    return str(value)


@on_input("video_setting")
async def on_setting(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    key = str(payload["key"])
    raw = (message.text or "").strip()
    if key == "video_channel_id":
        await set_channel(ctx, raw)
    else:
        await ctx.uow.settings.set(key, await _parse(ctx, key, raw))
    await finish_input(ctx)
    await ctx.uow.flush()
    await show(message, await card_panel(ctx), ctx.bot)
