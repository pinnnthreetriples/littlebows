"""Typed values of the «🎮 Игры» screens: names, prices of a try, prize videos, weights, names."""

from typing import Any

from aiogram.types import Message

from shop_bot.handlers.admin.common import on_input
from shop_bot.handlers.admin.game_ask import (
    ask,
    coupon_asked,
    game_cb,
    parse_cap,
    parse_paid_weight,
    parse_price,
    parse_prize,
    parse_prize_title,
    parse_stars,
    parse_title,
    parse_weight,
    videos_word,
)
from shop_bot.handlers.admin.game_prizes import get_prize, prize_panel
from shop_bot.handlers.admin.games import card_panel, get_game, list_panel
from shop_bot.handlers.context import Ctx, finish_input
from shop_bot.handlers.ui import show
from shop_bot.services import admin_journal, main_only
from shop_bot.services.games import editor
from shop_bot.services.games.limits import set_cap


@on_input("game_title")
async def on_game_title(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    game = await get_game(ctx, int(payload["game_id"]))
    before = game.title
    game.title = parse_title(message.text or "")
    target = f"«{before}»: название"
    admin_journal.changed(ctx.uow, ctx.user_id, "game_edit", target, before, game.title)
    await finish_input(ctx)
    await ctx.uow.flush()
    await show(message, await card_panel(ctx, game), ctx)


@on_input("try_price_stars")
async def on_try_price_stars(message: Message, ctx: Ctx, _payload: dict[str, Any]) -> None:
    await editor.set_try_price(ctx.uow, stars=parse_stars(message.text or ""))
    await finish_input(ctx)
    await show(message, await list_panel(ctx), ctx)


@on_input("try_price_usd")
async def on_try_price_usd(message: Message, ctx: Ctx, _payload: dict[str, Any]) -> None:
    await editor.set_try_price(ctx.uow, cents=parse_price(message.text or ""))
    await finish_input(ctx)
    await show(message, await list_panel(ctx), ctx)


@on_input("reminder_hour")
async def on_reminder_hour(message: Message, ctx: Ctx, _payload: dict[str, Any]) -> None:
    text = (message.text or "").strip()
    await editor.set_reminder_hour(ctx.uow, int(text) if text.isdigit() else -1)
    await finish_input(ctx)
    await show(message, await list_panel(ctx), ctx)


@on_input("game_cap")
async def on_game_cap(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    await set_cap(ctx.uow, str(payload["field"]), parse_cap(message.text or ""))
    await finish_input(ctx)
    await show(message, await list_panel(ctx), ctx)


@on_input("prize_new_videos")
async def on_prize_new_videos(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    game = await get_game(ctx, int(payload["game_id"]))
    videos, tries, discount = parse_prize(message.text or "")
    main_only.require_discount(ctx.config, ctx.user_id, discount)
    coupon = coupon_asked(message.text or "")
    text = (
        f"Приз: {videos_word(videos, tries, discount, coupon)}. Какой у него вес? Шанс = вес / сумма весов призов, "
        "на которые хватает видео в архиве.\n\n"
        f"Пришлите целое число от {editor.WEIGHT_MIN} до {editor.WEIGHT_MAX}, например 30."
    )
    screen = await ask(
        ctx,
        "prize_new_weight",
        text,
        game_cb("item", game.id),
        game_id=game.id,
        videos=videos,
        tries=tries,
        discount=discount,
        coupon=coupon,
    )
    await show(message, screen, ctx)


@on_input("prize_new_weight")
async def on_prize_new_weight(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    game = await get_game(ctx, int(payload["game_id"]))
    weight = parse_weight(message.text or "")
    await editor.add_prize(
        ctx.uow,
        int(payload["videos"]),
        weight,
        tries=int(payload["tries"]),
        discount=int(payload.get("discount", 0)),
        coupon=bool(payload.get("coupon", False)),
    )
    await finish_input(ctx)
    await show(message, await card_panel(ctx, game), ctx)


@on_input("prize_videos")
async def on_prize_videos(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    prize = await editor.prize_of(ctx.uow, int(payload["item_id"]))
    videos, tries, discount = parse_prize(message.text or "")
    if discount != prize.discount_pct:  # a big one from the main admin may stay
        main_only.require_discount(ctx.config, ctx.user_id, discount)
    coupon = coupon_asked(message.text or "")
    await editor.edit_prize(
        ctx.uow, prize, videos=videos, tries=tries, discount=discount, coupon=coupon
    )
    await finish_input(ctx)
    await show(message, await prize_panel(ctx, prize), ctx)


@on_input("prize_weight")
async def on_prize_weight(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    prize = await editor.prize_of(ctx.uow, int(payload["item_id"]))
    await editor.edit_prize(ctx.uow, prize, weight=parse_weight(message.text or ""))
    await finish_input(ctx)
    await show(message, await prize_panel(ctx, prize), ctx)


@on_input("prize_paid_weight")
async def on_prize_paid_weight(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    prize = await editor.prize_of(ctx.uow, int(payload["item_id"]))
    weight = parse_paid_weight(message.text or "")
    await editor.edit_prize(ctx.uow, prize, paid_weight=weight)
    await finish_input(ctx)
    await show(message, await prize_panel(ctx, prize), ctx)


@on_input("prize_title")
async def on_prize_title(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    """The name is Russian whatever language the admin views the shop in (the admin panel is
    Russian), so it is always translated; the old translations go with the old name."""
    prize = await get_prize(ctx, int(payload["item_id"]))
    title = parse_prize_title(message.text or "")
    editor.note_title(ctx.uow, prize, title)
    await editor.set_title(ctx.uow, ctx.maker, ctx.config, prize, title)
    await finish_input(ctx)
    await show(message, await prize_panel(ctx, prize), ctx)
