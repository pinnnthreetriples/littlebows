"""«🎬 Видео»: «Купили за месяц» (editable start of month + daily random growth) and «В наличии»
(manual) for the regular videos screen (services/video_counts.py)."""

from typing import Any

from aiogram.types import Message

from shop_bot.handlers.admin.common import adm, back, on_input, panel, section
from shop_bot.handlers.admin.game_ask import ask
from shop_bot.handlers.admin.videos import COUNT_LABELS, card_panel
from shop_bot.handlers.context import Ctx, finish_input
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.errors import Notice
from shop_bot.services.render import Rendered
from shop_bot.services.video_counts import (
    DAILY_KEY,
    KEYS,
    MAX_DIGITS,
    canonical_daily,
    format_daily,
    shown,
    values,
)

ASK_START = (
    "🏁 Старт месяца: пришлите стартовое число для 1-го числа каждого месяца "
    "(например 20) или «-», чтобы скрыть строку «Купили за месяц»."
)
ASK_DAILY = (
    "📈 Рост в день: пришлите диапазон (например 6-10) или одно число (например 8), "
    "или «-», чтобы выключить авторост."
)
ASK_STOCK = "{label}: пришлите число для экрана «Купить видео» или «-», чтобы убрать строку."
TARGETS = {**KEYS, "daily": DAILY_KEY}


async def bought_panel(ctx: Ctx) -> Rendered:
    settings = ctx.uow.settings
    start_text = shown(await settings.get(KEYS["bought"], fresh=True))
    daily_text = format_daily(await settings.get(DAILY_KEY, fresh=True))
    current = (await values(ctx.uow, tz=ctx.config.tz))["bought"]
    on_screen = current or ("скрыто (задайте старт месяца)" if daily_text else "скрыто")
    text = "\n".join(
        [
            COUNT_LABELS["bought"],
            "",
            f"Сейчас на экране: {on_screen}",
            f"Старт месяца: {start_text or 'не задано'}",
            f"Рост в день: {daily_text or 'выключен'}",
        ]
    )
    rows = [
        [
            cb(
                f"🏁 Старт месяца: {start_text or 'не задано'}",
                adm("video_counts", "set", value="bought"),
            )
        ],
        [
            cb(
                f"📈 Рост в день: {daily_text or 'выключен'}",
                adm("video_counts", "set", value="daily"),
            )
        ],
        back("videos"),
    ]
    return panel(text, rows)


@section("video_counts")
async def counts_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "bought":
        return await bought_panel(ctx)
    if data.action == "set" and data.value == "bought":
        return await ask(
            ctx, "video_count", ASK_START, adm("video_counts", "bought"), name="bought"
        )
    if data.action == "set" and data.value == "daily":
        return await ask(ctx, "video_count", ASK_DAILY, adm("video_counts", "bought"), name="daily")
    if data.action == "set" and data.value == "stock":
        text = ASK_STOCK.format(label=COUNT_LABELS["stock"])
        return await ask(ctx, "video_count", text, adm("videos"), name="stock")
    return await card_panel(ctx)


def _parse_int(raw: str) -> str:
    if raw == "-":
        return ""
    if not raw.isascii() or not raw.isdecimal() or len(raw) > MAX_DIGITS:
        raise Notice("Нужно целое число, например 1240, или «-», чтобы убрать строку.")
    return str(int(raw))


def _parse_daily(raw: str) -> str:
    try:
        return canonical_daily(raw)
    except ValueError as exc:
        raise Notice(
            "Нужен диапазон вроде 6-10 (первое число не больше второго), одно число "
            "или «-», чтобы выключить авторост."
        ) from exc


@on_input("video_count")
async def on_count(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    name = str(payload["name"])
    if name not in TARGETS:  # a question left over from an older version of the screen
        raise Notice("Откройте «🎬 Видео» заново.")
    raw = (message.text or "").strip()
    parsed = _parse_daily(raw) if name == "daily" else _parse_int(raw)
    await ctx.uow.settings.set(TARGETS[name], parsed)
    await finish_input(ctx)
    await ctx.uow.flush()
    screen = await card_panel(ctx) if name == "stock" else await bought_panel(ctx)
    await show(message, screen, ctx)
