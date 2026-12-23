"""«🎬 Видео › Новичкам»: the shared beginners' offer, its count, order and channel videos."""

from typing import Any

from aiogram.types import Message

from shop_bot.handlers.admin.common import on_input, panel, section
from shop_bot.handlers.admin.game_ask import ask
from shop_bot.handlers.admin.video_starter_inputs import (
    editing,
    import_videos,
    prepare_sequence,
    sequence_links,
    sequence_text,
    validate,
)
from shop_bot.handlers.admin.video_starter_view import (
    channel_videos,
    counts,
    load,
    orders,
    overview,
    route,
)
from shop_bot.handlers.context import Ctx, finish_input
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.video_starter import COUNT, ENABLED
from shop_bot.services import admin_journal
from shop_bot.services.errors import Notice
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.video_starter_scan import ready_videos

COUNT_MAX = 1000
PROMPTS = {
    "count": "Сколько первых полученных видео выдавать по подборке? Целое число от 1 до "
    f"{COUNT_MAX}. Изменение действует только для тех, кто ещё не получал видео.",
    "order": "Пришлите номера постов канала новичков в нужном порядке через пробел или запятую, "
    "например: 12, 7, 25, 9, 18. Можно ссылки на посты, по одной на строку. "
    "Сначала добавьте видео: «🎞 Видео канала → ➕ Добавить видео». Для длинного списка можно .txt-файл. "
    "0 — очистить порядок.",
    "import": "Перешлите видео из канала новичков или пришлите ссылки на его посты. "
    "Можно диапазон: https://t.me/c/12345/ 1-20. Пересылка сохраняет файл для надёжной доставки. "
    "После импорта откройте «Новичкам › 📋 Порядок → Добавить новые в конец»: "
    "сами новые посты в порядок не попадают.",
}


async def card(ctx: Ctx, note: str = "") -> Rendered:
    return overview(await load(ctx), note)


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
    rows.append([cb("⬅️ К порядку", route("orders"))])
    text = f"📋 Видео канала новичков · {page}/{pages}\nНажимайте ➕ в нужном порядке. "
    text += "Отмеченные видео уже в порядке; изменить его можно через «Ввести вручную»."
    return panel(text, rows)


async def prompt(ctx: Ctx, action: str) -> Rendered:
    text = PROMPTS[action]
    if action == "order":
        links = await ctx.uow.video_starter.sequence()
        numbers = await ctx.uow.video_starter.post_numbers(links[:100])
        order = [str(numbers.get(v.id, v.id)) for v in links[:100]]
        text += "\nСейчас: " + (", ".join(order) or "пусто")
        if len(links) > 100:
            text += f" … всего {len(links)} позиций."
    cancel = route("channel_videos") if action == "import" else route()
    return await ask(ctx, "video_starter", text, cancel, action=action)


@section("video_starter")
async def starter_section(ctx: Ctx, data: AdmCb) -> Rendered:
    action = data.action
    if action in PROMPTS:
        return await prompt(ctx, action)
    if action in SCREENS:
        return await SCREENS[action](ctx, data)
    if action in ACTIONS:
        note = await ACTIONS[action](ctx, data)
        if action in ORDER_ACTIONS:  # the others are settings: they tell of themselves
            note_order(ctx)
        await ctx.uow.commit()
        if action in ORDER_ACTIONS:
            return await orders_screen(ctx, data, note)
        return await card(ctx, note)
    return await card(ctx)


def note_order(ctx: Ctx) -> None:
    admin_journal.note(ctx.uow, ctx.uow.actor, "starter", "изменён порядок видео")


async def counts_screen(ctx: Ctx, _data: AdmCb) -> Rendered:
    return counts(await load(ctx))


async def orders_screen(ctx: Ctx, _data: AdmCb, note: str = "") -> Rendered:
    screen = orders(await load(ctx))
    return Rendered(text=f"{note}\n\n{screen.text}" if note else screen.text, rows=screen.rows)


async def inventory_screen(ctx: Ctx, data: AdmCb) -> Rendered:
    return await inventory_panel(ctx, data.page)


async def channel_videos_screen(ctx: Ctx, _data: AdmCb) -> Rendered:
    return channel_videos(await load(ctx))


async def scan_screen(ctx: Ctx, _data: AdmCb) -> Rendered:
    offer = await load(ctx)
    found = offer.scan
    note = f"🔄 Проверено: найдено видео — {found.total}, готовы к выдаче — {found.ready}."
    return channel_videos(offer, note)


async def append_screen(ctx: Ctx, data: AdmCb) -> Rendered:
    await append_video(ctx, data.item_id)
    await ctx.uow.commit()
    return await inventory_panel(ctx, data.page)


SCREENS = {
    "counts": counts_screen,
    "orders": orders_screen,
    "inventory": inventory_screen,
    "channel_videos": channel_videos_screen,
    "scan": scan_screen,
    "append": append_screen,
}


async def toggle(ctx: Ctx, _data: AdmCb | None = None) -> str:
    async with editing(ctx):
        enabled = await ctx.uow.settings.get_bool(ENABLED)
        if not enabled:
            await validate(ctx, await ctx.uow.video_starter.sequence())
        await ctx.uow.settings.set(ENABLED, "0" if enabled else "1")
    return "✅ Подборка выключена." if enabled else "✅ Подборка включена."


async def append_video(ctx: Ctx, item_id: int) -> None:
    async with editing(ctx):
        links = await ctx.uow.video_starter.sequence()
        found = [v for v in await ctx.uow.video_starter.inventory() if v.id == item_id]
        if not found or not found[0].active:
            raise Notice("Видео недоступно. Обновите список.")
        if item_id not in {v.id for v in links}:
            await ctx.uow.video_starter.set_sequence([*links, found[0]])
            note_order(ctx)


async def change_count(ctx: Ctx, count: int) -> None:
    async with editing(ctx):
        if await ctx.uow.settings.get_bool(ENABLED):
            await validate(ctx, await ctx.uow.video_starter.sequence(), count)
        await ctx.uow.settings.set(COUNT, str(count))


async def preset(ctx: Ctx, data: AdmCb) -> str:
    if not 1 <= data.item_id <= COUNT_MAX:
        raise Notice("Выберите количество кнопкой или введите своё.")
    await change_count(ctx, data.item_id)
    return f"✅ Первых видео: {data.item_id}."


async def save_count(ctx: Ctx, raw: str) -> None:
    if not raw.isdecimal() or len(raw) > 4 or not 1 <= int(raw) <= COUNT_MAX:
        raise Notice(f"Нужно целое число от 1 до {COUNT_MAX}.")
    await change_count(ctx, int(raw))


async def fill_order(ctx: Ctx, *, keep: bool) -> int:
    """The order is the ready videos of the channel by post number, after the kept ones."""
    async with editing(ctx):
        inventory = await ctx.uow.video_starter.inventory()
        numbers = await ctx.uow.video_starter.post_numbers(inventory)
        current = await ctx.uow.video_starter.sequence() if keep else []
        placed = {v.id for v in current}
        fresh = [v for v in ready_videos(inventory, numbers) if v.id not in placed]
        if not fresh:
            raise Notice(
                "Все готовые видео канала уже в порядке."
                if keep and current
                else "В канале нет готовых видео. Опубликуйте их или перешлите посты боту."
            )
        links = [*current, *fresh]
        if await ctx.uow.settings.get_bool(ENABLED):
            await validate(ctx, links)
        await ctx.uow.video_starter.set_sequence(links)
        return len(links)


async def autofill(ctx: Ctx, _data: AdmCb) -> str:
    return f"✅ Порядок по номерам постов: {await fill_order(ctx, keep=False)} поз."


async def extend(ctx: Ctx, _data: AdmCb) -> str:
    return f"✅ Новые видео добавлены в конец: всего {await fill_order(ctx, keep=True)} поз."


async def clear(ctx: Ctx, _data: AdmCb) -> str:
    async with editing(ctx):
        if await ctx.uow.settings.get_bool(ENABLED):
            raise Notice("Сначала выключите подборку.")
        await ctx.uow.video_starter.set_sequence([])
    return "✅ Порядок очищен."


ORDER_ACTIONS = ("autofill", "extend", "clear")
ACTIONS = {
    "toggle": toggle,
    "preset": preset,
    "autofill": autofill,
    "extend": extend,
    "clear": clear,
}


async def save_order(ctx: Ctx, raw: str) -> None:
    channel, urls = await prepare_sequence(ctx, raw)
    async with editing(ctx):
        links = await sequence_links(ctx, channel, urls)
        if await ctx.uow.settings.get_bool(ENABLED):
            await validate(ctx, links)
        await ctx.uow.video_starter.set_sequence(links)


INPUT_HANDLERS = {
    "count": save_count,
    "order": save_order,
}


async def read_input(ctx: Ctx, message: Message, action: str) -> str:
    if action == "order":
        return await sequence_text(ctx, message)
    return (message.text or "").strip()


@on_input("video_starter")
async def on_value(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    action = str(payload["action"])
    if action == "import":
        added = await import_videos(ctx, message)
        if added:
            admin_journal.note(ctx.uow, ctx.user_id, "archive", f"добавлено видео: {added}")
        await ctx.uow.commit()
        await show(
            message,
            panel(
                f"Добавлено: {added}. Пришлите ещё или нажмите «Готово».",
                [[cb("✅ Готово", route("channel_videos"))]],
            ),
            ctx,
        )
        return
    handler = INPUT_HANDLERS.get(action)
    if handler is None:
        raise Notice("Откройте «Видео › Новичкам» заново.")
    await handler(ctx, await read_input(ctx, message, action))
    if action == "order":
        note_order(ctx)
    await ctx.uow.commit()
    await finish_input(ctx)
    await show(message, await card(ctx, "✅ Сохранено."), ctx)
