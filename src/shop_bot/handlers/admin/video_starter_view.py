"""Screens of the beginners' offer: the overview, the count and the order of the first videos."""

from dataclasses import dataclass

from shop_bot.db.models.videos import VideoLink
from shop_bot.handlers.admin.common import adm, panel
from shop_bot.handlers.admin.video_channel_info import ChannelInfo, channel_info
from shop_bot.handlers.admin.video_starter_inputs import validate
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.repos.video_starter import CHANNEL, COUNT, ENABLED
from shop_bot.services.errors import Notice
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.video_starter_scan import Scan, has_file, post_number, scan

PRESETS = (2, 5, 6, 7, 8)
LISTED = 10


def route(action: str = "list", page: int = 1, item_id: int = 0) -> str:
    return adm("video_starter", action, page=page, item_id=item_id)


@dataclass(frozen=True)
class Offer:
    enabled: bool
    count: int
    info: ChannelInfo
    scan: Scan
    order: list[VideoLink]
    numbers: dict[int, int]
    problem: str


async def load(ctx: Ctx) -> Offer:
    settings = ctx.uow.settings
    channel = await settings.get(CHANNEL)
    inventory = await ctx.uow.video_starter.inventory()
    order = await ctx.uow.video_starter.sequence()
    numbers = await ctx.uow.video_starter.post_numbers([*inventory, *order]) if channel else {}
    problem = ""
    try:
        await validate(ctx, order)
    except Notice as error:
        problem = str(error)
    return Offer(
        enabled=await settings.get_bool(ENABLED),
        count=await settings.get_int(COUNT),
        info=await channel_info(ctx, channel),
        scan=scan(inventory, order, numbers),
        order=order,
        numbers=numbers,
        problem=problem,
    )


def posts(numbers: list[int]) -> str:
    shown = ", ".join(f"№{n}" for n in numbers[:LISTED])
    return shown + (f" и ещё {len(numbers) - LISTED}" if len(numbers) > LISTED else "")


def channel_lines(offer: Offer) -> list[str]:
    lines = ["1️⃣ Канал новичков", f"📺 {offer.info.name}"]
    if offer.info.access:
        lines.append(offer.info.access)
    return lines


def video_lines(offer: Offer) -> list[str]:
    found = offer.scan
    lines = ["2️⃣ Видео в канале"]
    if not offer.info.ref:
        return [*lines, "Подключите канал, и бот посчитает видео в нём."]
    lines.append(f"📦 Найдено: {found.total} · готовы к выдаче: {found.ready}")
    if found.first_post is not None:
        lines.append(f"Посты №{found.first_post}–№{found.last_post}")
    if found.without_file:
        lines.append(
            f"📎 Без файла: {posts(found.without_file)} — перешлите эти посты боту "
            "через «➕ Добавить видео»."
        )
    if found.disabled:
        lines.append(f"🚫 Отключены: {found.disabled}")
    if not found.total:
        lines.append("Пока пусто: опубликуйте видео в канале или нажмите «➕ Добавить видео».")
    lines.append(
        "ℹ️ Telegram не даёт боту читать историю канала: бот знает видео, опубликованные при "
        "нём или добавленные пересылкой и ссылкой."
    )
    return lines


def order_lines(offer: Offer) -> list[str]:
    found = offer.scan
    lines = ["3️⃣ Выдача новичку", f"🔢 Первых видео: {offer.count} из {found.ready} готовых"]
    if offer.order:
        first = [post_number(v, offer.numbers) for v in offer.order[:5]]
        lines.append(f"📋 Порядок: {len(offer.order)} поз. · начало: {posts(first)}")
    else:
        lines.append("📋 Порядок не задан")
    if found.loose:
        lines.append(f"🆕 Не в порядке: {len(found.loose)} — «📋 Порядок → Добавить новые».")
    return lines


def overview_text(offer: Offer, note: str = "") -> str:
    status = "✅ включено" if offer.enabled else "⏸ выключено"
    if offer.problem:
        verdict = f"⚠️ {offer.problem}"
    else:
        verdict = "✅ Всё готово" + ("" if offer.enabled else ": можно включать.")
    blocks = [
        [note, f"🌱 Первые видео для новичков · {status}"],
        channel_lines(offer),
        video_lines(offer),
        order_lines(offer),
        [
            verdict,
            "",
            "Только для тех, кто ещё не получал видео: количество и порядок закрепляются "
            "за человеком при первой оплате или подарке. Покупки, выигрыши и подарки "
            "расходуют одну подборку, дальше — обычный архив. Покупатель не видит ни названия "
            "подборки, ни канала.",
        ],
    ]
    return "\n\n".join("\n".join(block) for block in blocks).strip()


def overview(offer: Offer, note: str = "") -> Rendered:
    channel = "✏️ Изменить канал" if offer.info.ref else "➕ Подключить канал"
    rows: Rows = [
        [cb("⏸ Выключить" if offer.enabled else "▶️ Включить", route("toggle"))],
        [cb(channel, route("channel")), cb("🔄 Сканировать", route("scan"))],
        [cb(f"🔢 Количество: {offer.count}", route("counts")), cb("📋 Порядок", route("orders"))],
        [cb("➕ Добавить видео", route("import"), "success")],
        [cb("📺 Оба канала", adm("video_sources"))],
        [cb("⬅️ К видео", adm("videos"))],
    ]
    return panel(overview_text(offer, note), rows)


def counts(offer: Offer) -> Rendered:
    ready = offer.scan.ready
    text = (
        f"🔢 Сколько первых видео получит новичок?\n\nСейчас: {offer.count}\n"
        f"В канале готово к выдаче: {ready}\n\n"
        "Число применяется к тем, кто ещё не получал видео. Можно выбрать больше, чем есть "
        "в канале, пока подборка выключена, но включить её получится, когда видео хватит."
    )
    rows: Rows = []
    if ready:
        rows.append(
            [
                cb(
                    f"{'✓ ' if ready == offer.count else ''}Все {ready}",
                    route("preset", item_id=ready),
                )
            ]
        )
    rows.append(
        [
            cb(f"{'✓ ' if n == offer.count else ''}{n}", route("preset", item_id=n))
            for n in PRESETS
            if n != ready
        ]
    )
    rows.append([cb("✏️ Своё число", route("count"))])
    rows.append([cb("⬅️ Назад", route())])
    return panel(text, rows)


def position_line(n: int, link: VideoLink, offer: Offer) -> str:
    line = f"{n}. Пост №{post_number(link, offer.numbers)}"
    if not link.active:
        line += " · отключено"
    elif not has_file(link):
        line += " · без файла"
    return line + (" · запас" if n > offer.count else "")


def orders(offer: Offer, note: str = "") -> Rendered:
    lines = [
        note,
        "📋 Порядок выдачи",
        "",
        f"Нужно позиций: {offer.count} · задано: {len(offer.order)}",
        "Проще всего взять все видео канала по номерам постов.",
        "",
    ]
    lines += [position_line(n, v, offer) for n, v in enumerate(offer.order[:LISTED], 1)]
    if len(offer.order) > LISTED:
        lines.append(f"… ещё {len(offer.order) - LISTED}")
    if offer.scan.loose:
        lines.append(f"\n🆕 Не в порядке: {len(offer.scan.loose)}")
    rows: Rows = [[cb("🪄 Расставить по номерам постов", route("autofill"), "success")]]
    if offer.scan.loose:
        rows.append([cb("➕ Добавить новые в конец", route("extend"))])
    rows += [
        [cb("↕️ Ввести вручную", route("order")), cb("📋 Выбрать по одному", route("inventory"))],
        [cb("🗑 Очистить порядок", route("clear"))],
        [cb("⬅️ Назад", route())],
    ]
    return panel("\n".join(lines), rows)
