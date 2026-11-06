"""Typed values of the «🎮 Игры» screens: titles, stakes and prize weights."""

from typing import Any

from aiogram.types import Message

from shop_bot.handlers.admin.common import finish_input, on_input
from shop_bot.handlers.admin.game_ask import (
    ask,
    game_cb,
    parse_price,
    parse_title,
    parse_videos,
    parse_weight,
    tier_cb,
    videos_word,
)
from shop_bot.handlers.admin.game_tiers import get_prize, get_tier, prize_panel, tier_panel
from shop_bot.handlers.admin.games import card_panel, get_game
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show


@on_input("game_title")
async def on_game_title(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    game = await get_game(ctx, int(payload["game_id"]))
    game.title = parse_title(message.text or "")
    await finish_input(ctx)
    await ctx.uow.flush()
    await show(message, await card_panel(ctx, game), ctx.bot)


@on_input("tier_new_title")
async def on_tier_new_title(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    game = await get_game(ctx, int(payload["game_id"]))
    title = parse_title(message.text or "")
    text = f"Уровень «{title}». Какая ставка? Пришлите сумму в долларах: 1, 3,50 или $5."
    screen = await ask(
        ctx, "tier_new_price", text, game_cb("item", game.id), game_id=game.id, title=title
    )
    await show(message, screen, ctx.bot)


@on_input("tier_new_price")
async def on_tier_new_price(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    game = await get_game(ctx, int(payload["game_id"]))
    tier = await ctx.uow.games.add_tier(
        game.id, str(payload["title"]), parse_price(message.text or "")
    )
    await finish_input(ctx)
    await show(message, await tier_panel(ctx, tier), ctx.bot)


@on_input("tier_title")
async def on_tier_title(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    tier = await get_tier(ctx, int(payload["item_id"]))
    tier.title = parse_title(message.text or "")
    await finish_input(ctx)
    await ctx.uow.flush()
    await show(message, await tier_panel(ctx, tier), ctx.bot)


@on_input("tier_price")
async def on_tier_price(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    tier = await get_tier(ctx, int(payload["item_id"]))
    tier.price_cents = parse_price(message.text or "")
    await finish_input(ctx)
    await ctx.uow.flush()
    await show(message, await tier_panel(ctx, tier), ctx.bot)


@on_input("game_free")
async def on_game_free(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    game = await get_game(ctx, int(payload["game_id"]))
    game.free_videos = parse_videos(message.text or "", minimum=1)
    await finish_input(ctx)
    await ctx.uow.flush()
    await show(message, await card_panel(ctx, game), ctx.bot)


@on_input("prize_new_videos")
async def on_prize_new_videos(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    tier = await get_tier(ctx, int(payload["item_id"]))
    videos = parse_videos(message.text or "")
    text = (
        f"Приз: {videos_word(videos)}. Какой у него вес? Шанс = вес / сумма весов уровня.\n\n"
        "Пришлите целое число, например 30."
    )
    cancel = tier_cb("item", tier.id)
    screen = await ask(ctx, "prize_new_weight", text, cancel, item_id=tier.id, videos=videos)
    await show(message, screen, ctx.bot)


@on_input("prize_new_weight")
async def on_prize_new_weight(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    tier = await get_tier(ctx, int(payload["item_id"]))
    weight = parse_weight(message.text or "")
    await ctx.uow.games.add_prize(tier.id, int(payload["videos"]), weight)
    await finish_input(ctx)
    await show(message, await tier_panel(ctx, tier), ctx.bot)


@on_input("prize_videos")
async def on_prize_videos(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    prize = await get_prize(ctx, int(payload["item_id"]))
    prize.videos_count = parse_videos(message.text or "")
    await finish_input(ctx)
    await ctx.uow.flush()
    await show(message, await prize_panel(ctx, prize, await get_tier(ctx, prize.tier_id)), ctx.bot)


@on_input("prize_weight")
async def on_prize_weight(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    prize = await get_prize(ctx, int(payload["item_id"]))
    weight = parse_weight(message.text or "")
    await ctx.uow.games.update_prize(prize.id, weight)
    prize.weight = weight
    await finish_input(ctx)
    await show(message, await prize_panel(ctx, prize, await get_tier(ctx, prize.tier_id)), ctx.bot)
