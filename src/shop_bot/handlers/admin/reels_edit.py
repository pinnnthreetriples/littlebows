"""The actions of «🎰 Барабаны»: the switch, the limits, and changing or deleting a prize."""

from collections.abc import Awaitable, Callable
from typing import Any

from aiogram.types import Message

from shop_bot.db.models.reels import ReelPrize
from shop_bot.handlers.admin import reels_add
from shop_bot.handlers.admin.common import finish_input, on_input, panel, section
from shop_bot.handlers.admin.game_ask import ask
from shop_bot.handlers.admin.reels import SETTINGS, list_panel, prize_panel, shown
from shop_bot.handlers.admin.reels_common import (
    AMOUNT_ASKS,
    OFF,
    ON,
    PAID_ABOUT,
    WEIGHT_ABOUT,
    amount_text,
    parse_whole,
    prize_text,
    reel_cb,
)
from shop_bot.handlers.admin.reels_stats import stats_panel
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.games.reels import editor, rules
from shop_bot.services.render import Rendered, Rows


def _no(prize: ReelPrize) -> Rows:
    return [[cb("Отмена", reel_cb("item", prize.id))]]


async def _item(ctx: Ctx, prize: ReelPrize, _data: AdmCb) -> Rendered:
    return await prize_panel(ctx, prize)


async def _ask_amount(ctx: Ctx, prize: ReelPrize, kind: str) -> Rendered:
    low, high = rules.AMOUNTS[kind]
    now = amount_text(prize.kind, prize.amount)
    text = f"{AMOUNT_ASKS[kind]} Сейчас: {now}\n\nПришлите целое число от {low} до {high}."
    back_to = reel_cb("item", prize.id)
    return await ask(ctx, "reel_amount", text, back_to, item_id=prize.id, prize_kind=kind)


async def _amount(ctx: Ctx, prize: ReelPrize, _data: AdmCb) -> Rendered:
    return await _ask_amount(ctx, prize, prize.kind)


async def _kind(ctx: Ctx, prize: ReelPrize, _data: AdmCb) -> Rendered:
    rows = reels_add.kind_rows("kindto", prize.id, empty=False)
    return panel("Что получит игрок?", rows + _no(prize))


async def _kind_to(ctx: Ctx, prize: ReelPrize, data: AdmCb) -> Rendered:
    """A new kind has an amount of its own, so both are saved together."""
    return await _ask_amount(ctx, prize, data.value)


async def _symbol(ctx: Ctx, prize: ReelPrize, _data: AdmCb) -> Rendered:
    rows = reels_add.symbol_rows("symbolto", prize.id)
    return panel("Какая картинка на линии?", rows + _no(prize))


async def _symbol_to(ctx: Ctx, prize: ReelPrize, data: AdmCb) -> Rendered:
    await editor.edit_prize(ctx.uow, prize, symbol=data.value)
    return await prize_panel(ctx, prize)


async def _shape(ctx: Ctx, prize: ReelPrize, _data: AdmCb) -> Rendered:
    rows = await reels_add.shape_rows(ctx, str(prize.symbol), "shapeto", prize.id)
    return panel("Сколько картинок в ряд и в скольких рядах?", rows + _no(prize))


async def _shape_to(ctx: Ctx, prize: ReelPrize, data: AdmCb) -> Rendered:
    length, rows = data.value.split(".")
    await editor.edit_prize(ctx.uow, prize, length=int(length), rows=int(rows))
    return await prize_panel(ctx, prize)


async def _weight(ctx: Ctx, prize: ReelPrize, data: AdmCb) -> Rendered:
    field, about = ("weight", WEIGHT_ABOUT) if data.action == "weight" else ("paid_weight", "")
    about = about or PAID_ABOUT
    now = getattr(prize, field)
    text = (
        f"Вес приза. Сейчас: {now}\n\n{about}\n\nПришлите целое число от 0 до {rules.WEIGHT_MAX}."
    )
    back_to = reel_cb("item", prize.id)
    return await ask(ctx, "reel_weight", text, back_to, item_id=prize.id, field=field)


async def _delete_ask(_ctx: Ctx, prize: ReelPrize, _data: AdmCb) -> Rendered:
    sure: Rows = [
        [cb("Да, удалить", reel_cb("delok", prize.id), "danger")],
        [cb("Нет", reel_cb("item", prize.id))],
    ]
    return panel(f"Удалить приз «{prize_text(prize)}»?", sure)


async def _delete(ctx: Ctx, prize: ReelPrize, _data: AdmCb) -> Rendered:
    await editor.delete_prize(ctx.uow, prize)
    screen = await list_panel(ctx)
    screen.toast = "Приз удалён"
    return screen


PRIZE_ACTIONS: dict[str, Callable[[Ctx, ReelPrize, AdmCb], Awaitable[Rendered]]] = {
    "item": _item,
    "amount": _amount,
    "kind": _kind,
    "kindto": _kind_to,
    "symbol": _symbol,
    "symbolto": _symbol_to,
    "shape": _shape,
    "shapeto": _shape_to,
    "weight": _weight,
    "paid": _weight,
    "del": _delete_ask,
    "delok": _delete,
}


async def _switch(ctx: Ctx, data: AdmCb) -> Rendered:
    """The button says which way: pressed twice, or on an old message, it does what is written on
    it and never the opposite."""
    if data.value in (ON, OFF):
        await editor.set_switch(ctx.uow, data.value == ON)
    return await list_panel(ctx)


async def _gears(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.value in (ON, OFF):
        await editor.set_gears(ctx.uow, data.value == ON)
    return await list_panel(ctx)


async def _setting(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.value not in SETTINGS:
        return await list_panel(ctx)
    label, _unit, _zero, about = SETTINGS[data.value]
    low, high = editor.SETTINGS[data.value]
    now = shown(data.value, await ctx.uow.settings.get_int(data.value))
    text = f"{label}. Сейчас: {now}\n\n{about}\n\nПришлите целое число от {low} до {high}."
    return await ask(ctx, "reel_setting", text, reel_cb("list"), key=data.value)


GAME_ACTIONS: dict[str, Callable[[Ctx, AdmCb], Awaitable[Rendered]]] = {
    "switch": _switch,
    "gears": _gears,
    "set": _setting,
    "stats": stats_panel,
    "add": reels_add.add_kind,
    "akind": reels_add.kind_chosen,
    "asymbol": reels_add.symbol_chosen,
    "ashape": reels_add.shape_chosen,
}


@section("reels")
async def reels_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action in PRIZE_ACTIONS:
        prize = await editor.prize_of(ctx.uow, data.item_id)
        return await PRIZE_ACTIONS[data.action](ctx, prize, data)
    if data.action in GAME_ACTIONS:
        return await GAME_ACTIONS[data.action](ctx, data)
    return await list_panel(ctx)


async def _saved(message: Message, ctx: Ctx, payload: dict[str, Any], **changes: object) -> None:
    prize = await editor.prize_of(ctx.uow, int(payload["item_id"]))
    await editor.edit_prize(ctx.uow, prize, **changes)
    await finish_input(ctx)
    await show(message, await prize_panel(ctx, prize), ctx)


@on_input("reel_amount")
async def on_amount(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    amount = parse_whole(message.text or "")
    await _saved(message, ctx, payload, kind=str(payload["prize_kind"]), amount=amount)


@on_input("reel_weight")
async def on_weight(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    await _saved(message, ctx, payload, **{str(payload["field"]): parse_whole(message.text or "")})


@on_input("reel_setting")
async def on_setting(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    await editor.set_setting(ctx.uow, str(payload["key"]), parse_whole(message.text or ""))
    await finish_input(ctx)
    await show(message, await list_panel(ctx), ctx)
