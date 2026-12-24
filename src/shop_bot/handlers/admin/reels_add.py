"""A new prize of «Барабаны», step by step: kind, amount, picture, line, the two weights. What is
chosen so far travels in the buttons (`value`: «kind.amount.symbol.length.rows»), so nothing is
kept or written until the last step, where editor.add_prize checks the whole prize."""

from typing import Any

from aiogram.types import Message

from shop_bot.handlers.admin.common import finish_input, on_input, panel
from shop_bot.handlers.admin.game_ask import ask
from shop_bot.handlers.admin.reels import prize_panel
from shop_bot.handlers.admin.reels_common import (
    AMOUNT_ASKS,
    KIND_NAMES,
    PAID_ABOUT,
    WEIGHT_ABOUT,
    line_text,
    parse_whole,
    reel_cb,
)
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.games.reels import editor, rules
from shop_bot.services.games.reels.draw import EMPTY
from shop_bot.services.games.reels.grid import LENGTHS, ROWS, SYMBOLS
from shop_bot.services.games.reels.names import SYMBOL_NAMES
from shop_bot.services.render import Rendered, Rows

CANCEL = [[cb("Отмена", reel_cb("list"))]]


def kind_rows(action: str, item_id: int = 0, *, empty: bool) -> Rows:
    return [
        [cb(name, reel_cb(action, item_id, kind))]
        for kind, name in KIND_NAMES.items()
        if empty or kind != EMPTY
    ]


def symbol_rows(action: str, item_id: int = 0, prefix: str = "") -> Rows:
    buttons = [cb(SYMBOL_NAMES[s], reel_cb(action, item_id, prefix + s)) for s in SYMBOLS]
    return [buttons[i : i + 2] for i in range(0, len(buttons), 2)]


async def shape_rows(
    ctx: Ctx, symbol: str, action: str, item_id: int = 0, prefix: str = ""
) -> Rows:
    """The lines of this symbol no other prize has taken."""
    taken = {
        (p.length, p.rows)
        for p in await ctx.uow.reels.prizes.all()
        if p.symbol == symbol and p.id != item_id
    }
    return [
        [cb(line_text(symbol, length, rows), reel_cb(action, item_id, f"{prefix}{length}.{rows}"))]
        for length in LENGTHS
        for rows in ROWS
        if (length, rows) not in taken
    ]


async def _ask_weight(ctx: Ctx, draft: dict[str, Any]) -> Rendered:
    text = f"Какой вес у приза? Пришлите целое число.\n\n{WEIGHT_ABOUT}"
    return await ask(ctx, "reel_new_weight", text, reel_cb("list"), draft=draft)


async def add_kind(ctx: Ctx, _data: AdmCb) -> Rendered:
    return panel("🎰 Новый приз. Что получит игрок?", kind_rows("akind", empty=True) + CANCEL)


async def kind_chosen(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.value == EMPTY:
        return await _ask_weight(ctx, {"kind": EMPTY})
    low, high = rules.AMOUNTS[data.value]
    text = f"{AMOUNT_ASKS[data.value]} Пришлите целое число от {low} до {high}."
    return await ask(ctx, "reel_new_amount", text, reel_cb("list"), prize_kind=data.value)


async def symbol_chosen(ctx: Ctx, data: AdmCb) -> Rendered:
    symbol = data.value.split(".")[-1]
    rows = await shape_rows(ctx, symbol, "ashape", prefix=f"{data.value}.")
    text = "Сколько картинок в ряд и в скольких рядах?"
    if not rows:
        text = "Все линии этой картинки уже заняты. Нажмите «Отмена» и выберите другую."
    return panel(text, rows + CANCEL)


async def shape_chosen(ctx: Ctx, data: AdmCb) -> Rendered:
    kind, amount, symbol, length, rows = data.value.split(".")
    draft = {
        "kind": kind,
        "amount": int(amount),
        "symbol": symbol,
        "length": int(length),
        "rows": int(rows),
    }
    return await _ask_weight(ctx, draft)


@on_input("reel_new_amount")
async def on_new_amount(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    kind, amount = str(payload["prize_kind"]), parse_whole(message.text or "")
    rules.check_amount(kind, amount)
    await finish_input(ctx)
    rows = symbol_rows("asymbol", prefix=f"{kind}.{amount}.")
    await show(message, panel("Какая картинка на линии?", rows + CANCEL), ctx)


@on_input("reel_new_weight")
async def on_new_weight(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    weight = parse_whole(message.text or "")
    rules.check_weight(weight)
    draft = dict(payload["draft"]) | {"weight": weight}
    text = f"Какой вес для купленных билетов? Пришлите целое число.\n\n{PAID_ABOUT}"
    screen = await ask(ctx, "reel_new_paid", text, reel_cb("list"), draft=draft)
    await show(message, screen, ctx)


@on_input("reel_new_paid")
async def on_new_paid(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    paid = parse_whole(message.text or "")
    prize = await editor.add_prize(ctx.uow, **dict(payload["draft"]), paid_weight=paid)
    await finish_input(ctx)
    await show(message, await prize_panel(ctx, prize), ctx)
