"""A compact admin editor for the shared starter offer."""

from functools import partial
from typing import Any

from aiogram.types import Message

from shop_bot.handlers.admin.common import adm, finish_input, on_input, panel, section
from shop_bot.handlers.admin.game_ask import ask
from shop_bot.handlers.admin.video_channels import set_channel
from shop_bot.handlers.admin.video_starter_inputs import (
    editing,
    import_videos,
    prepare_sequence,
    sequence_links,
    sequence_text,
    validate,
)
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.video_starter import CHANNEL, COUNT, ENABLED
from shop_bot.services.errors import Notice
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.video_starter import verified

PROMPTS = {
    "channel": "Пришлите ID второго закрытого канала: -100… или @username. "
    "Добавьте бота в канал. При смене канала подборка выключится; уже начатые сохранятся. "
    "0 — отключить канал.",
    "count": "Сколько первых полученных видео выдавать по подборке? Целое число от 1 до 1000. "
    "Изменение действует только для тех, кто ещё не получал видео.",
    "order": "Пришлите номера постов второго канала в нужном порядке через пробел или запятую, "
    "например: 12, 7, 25, 9, 18. Можно ссылки на посты, по одной на строку. "
    "Сначала добавьте видео через «Добавить видео». Для длинного списка можно .txt-файл. "
    "0 — очистить последовательность.",
    "import": "Перешлите видео из второго канала или пришлите ссылки на его посты. "
    "Можно диапазон: https://t.me/c/12345/ 1-20. Пересылка сохраняет файл для надёжной доставки. "
    "После импорта задайте порядок; новые посты не добавляются в последовательность сами.",
}


def route(action: str = "list", page: int = 1, item_id: int = 0) -> str:
    return adm("video_starter", action, page=page, item_id=item_id)


async def card(ctx: Ctx, note: str = "") -> Rendered:
    settings = ctx.uow.settings
    enabled = await settings.get_bool(ENABLED)
    count = await settings.get_int(COUNT)
    links = await ctx.uow.video_starter.sequence()
    inventory = await ctx.uow.video_starter.inventory()
    numbers = await ctx.uow.video_starter.post_numbers(links)
    lines = [
        f"🌱 Первые видео · {'включено' if enabled else 'выключено'}",
        "",
        f"📺 Второй канал: {await settings.get(CHANNEL) or 'не выбран'}",
        f"🔢 Первых видео: {count}",
        f"📦 Видео канала: {len(inventory)} · в последовательности: {len(links)}",
        "",
        "Только для тех, кто ещё не получал видео. При первой оплате или выдаче количество и порядок "
        "сохраняются для человека. Покупки и подарки расходуют одну подборку. Далее — обычный архив.",
        "Покупатель получает обычные сообщения магазина без названия подборки и канала.",
    ]
    for n, link in enumerate(links[:10], 1):
        lines.append(
            f"{n}. Пост №{numbers.get(link.id, link.id)}"
            + (" · недоступен" if not link.active else "")
        )
    if len(links) > 10:
        lines.append(f"… ещё {len(links) - 10}; полный порядок — в редакторе.")
    if (
        len(links) < count
        or any(not v.active for v in links[:count])
        or not verified(links[:count])
    ):
        lines.append(
            "⚠️ Заполните первые позиции активными видео и передайте боту сами видео для проверки повторов."
        )
    return panel("\n".join([note, *lines]).strip(), card_rows(enabled, count))


def card_rows(enabled: bool, count: int) -> Rows:
    rows: Rows = [
        [cb("⏸ Выключить" if enabled else "▶️ Включить", route("toggle"))],
        [cb("📺 Второй канал", route("channel")), cb(f"🔢 Количество: {count}", route("count"))],
        [
            cb("2", route("preset", item_id=2)),
            cb("5", route("preset", item_id=5)),
            cb("6", route("preset", item_id=6)),
        ],
        [cb("7", route("preset", item_id=7)), cb("8", route("preset", item_id=8))],
        [cb("↕️ Задать порядок", route("order")), cb("📋 Видео канала", route("inventory"))],
        [cb("➕ Добавить видео", route("import"), "success")],
        [cb("📺 Оба канала", adm("video_sources"))],
        [cb("⬅️ К видео", adm("videos"))],
    ]
    return rows


async def inventory_panel(ctx: Ctx, page: int) -> Rendered:
    videos = await ctx.uow.video_starter.inventory()
    sequence = await ctx.uow.video_starter.sequence()
    positions = {link.id: n for n, link in enumerate(sequence, 1)}
    numbers = await ctx.uow.video_starter.post_numbers(videos)
    pages = max(1, (len(videos) + 7) // 8)
    page = min(max(1, page), pages)
    rows: Rows = []
    for link in videos[(page - 1) * 8 : page * 8]:
        prefix = f"✓ {positions[link.id]}." if link.id in positions else "➕"
        label = f"{prefix} Пост №{numbers.get(link.id, link.id)}"
        rows.append([cb(label, route("append", page=page, item_id=link.id))])
    rows.append(
        [cb("◀️", route("inventory", page=page - 1)), cb("▶️", route("inventory", page=page + 1))]
    )
    rows.append([cb("⬅️ К подборке", route())])
    text = f"📋 Видео второго канала · {page}/{pages}\nНажимайте ➕ в нужном порядке. "
    text += "Отмеченные видео уже в последовательности; изменить её можно через «Задать порядок»."
    return panel(text, rows)


@section("video_starter")
async def starter_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "toggle":
        await toggle(ctx)
    elif data.action == "preset":
        if data.item_id not in (2, 5, 6, 7, 8):
            raise Notice("Выберите количество кнопкой или введите своё.")
        await change_count(ctx, data.item_id)
    elif data.action in PROMPTS:
        text = PROMPTS[data.action]
        if data.action == "order":
            links = await ctx.uow.video_starter.sequence()
            numbers = await ctx.uow.video_starter.post_numbers(links[:100])
            order = [str(numbers.get(v.id, v.id)) for v in links[:100]]
            text += "\nСейчас: " + (", ".join(order) or "пусто")
            if len(links) > 100:
                text += f" … всего {len(links)} позиций."
        return await ask(ctx, "video_starter", text, route(), action=data.action)
    elif data.action == "append":
        await append_video(ctx, data.item_id)
        await ctx.uow.commit()
        return await inventory_panel(ctx, data.page)
    elif data.action == "inventory":
        return await inventory_panel(ctx, data.page)
    await ctx.uow.commit()
    return await card(ctx)


async def toggle(ctx: Ctx) -> None:
    async with editing(ctx):
        enabled = await ctx.uow.settings.get_bool(ENABLED)
        if not enabled:
            await validate(ctx, await ctx.uow.video_starter.sequence())
        await ctx.uow.settings.set(ENABLED, "0" if enabled else "1")


async def append_video(ctx: Ctx, item_id: int) -> None:
    async with editing(ctx):
        links = await ctx.uow.video_starter.sequence()
        found = [v for v in await ctx.uow.video_starter.inventory() if v.id == item_id]
        if not found or not found[0].active:
            raise Notice("Видео недоступно. Обновите список.")
        if item_id not in {v.id for v in links}:
            await ctx.uow.video_starter.set_sequence([*links, found[0]])


async def change_count(ctx: Ctx, count: int) -> None:
    async with editing(ctx):
        if await ctx.uow.settings.get_bool(ENABLED):
            await validate(ctx, await ctx.uow.video_starter.sequence(), count)
        await ctx.uow.settings.set(COUNT, str(count))


async def save_count(ctx: Ctx, raw: str) -> None:
    if not raw.isdecimal() or len(raw) > 4 or not 1 <= int(raw) <= 1000:
        raise Notice("Нужно целое число от 1 до 1000.")
    await change_count(ctx, int(raw))


async def save_order(ctx: Ctx, raw: str) -> None:
    channel, urls = await prepare_sequence(ctx, raw)
    async with editing(ctx):
        links = await sequence_links(ctx, channel, urls)
        if await ctx.uow.settings.get_bool(ENABLED):
            await validate(ctx, links)
        await ctx.uow.video_starter.set_sequence(links)


INPUT_HANDLERS = {
    "channel": partial(set_channel, key=CHANNEL),
    "count": save_count,
    "order": save_order,
}


@on_input("video_starter")
async def on_value(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    action = str(payload["action"])
    if action == "import":
        added = await import_videos(ctx, message)
        await ctx.uow.commit()
        await show(
            message,
            panel(
                f"Добавлено: {added}. Пришлите ещё или нажмите «Готово».",
                [[cb("✅ Готово", route())]],
            ),
            ctx.bot,
        )
        return
    handler = INPUT_HANDLERS.get(action)
    if handler is None:
        raise Notice("Откройте настройки первых видео заново.")
    raw = await sequence_text(ctx, message) if action == "order" else (message.text or "").strip()
    await handler(ctx, raw)
    await ctx.uow.commit()
    await finish_input(ctx)
    await show(message, await card(ctx, "✅ Сохранено."), ctx.bot)
