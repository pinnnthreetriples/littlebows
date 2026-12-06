"""«🎬 Видео»: «Купили сегодня», «Купили за месяц» and «В наличии», the numbers the owner types
in for the regular videos screen and its picture (services/video_counts.py). «-» takes a number
away, and its line with it."""

from typing import Any

from aiogram.types import Message

from shop_bot.handlers.admin.common import adm, finish_input, on_input, section
from shop_bot.handlers.admin.game_ask import ask
from shop_bot.handlers.admin.videos import COUNT_LABELS, card_panel
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.errors import Notice
from shop_bot.services.render import Rendered
from shop_bot.services.video_counts import KEYS

MAX_DIGITS = 9
ASK = "{label}: пришлите число для экрана «Купить видео» или «-», чтобы убрать строку."


@section("video_counts")
async def counts_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "set" and data.value in KEYS:
        text = ASK.format(label=COUNT_LABELS[data.value])
        return await ask(ctx, "video_count", text, adm("videos"), name=data.value)
    return await card_panel(ctx)


def _parse(raw: str) -> str:
    if raw == "-":
        return ""
    if not raw.isdecimal() or len(raw) > MAX_DIGITS:
        raise Notice("Нужно целое число, например 1240, или «-», чтобы убрать строку.")
    return str(int(raw))


@on_input("video_count")
async def on_count(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    name = str(payload["name"])
    if name not in KEYS:  # a question left over from an older version of the screen
        raise Notice("Откройте «🎬 Видео» заново.")
    await ctx.uow.settings.set(KEYS[name], _parse((message.text or "").strip()))
    await finish_input(ctx)
    await ctx.uow.flush()
    await show(message, await card_panel(ctx), ctx.bot)
