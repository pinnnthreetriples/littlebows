"""A game's prize: its videos, weight, name (translated automatically) and chance."""

from collections.abc import Awaitable, Callable

from shop_bot.db.models.games import GamePrize
from shop_bot.handlers.admin.common import panel, section
from shop_bot.handlers.admin.game_ask import (
    ask,
    chance_base,
    game_cb,
    prize_cb,
    prize_how,
    prize_line,
    videos_word,
)
from shop_bot.handlers.admin.games import card_panel, get_game
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.errors import Notice
from shop_bot.services.games import editor
from shop_bot.services.render import Rendered, Rows


async def game_id_of(ctx: Ctx, prize: GamePrize) -> int:
    tier = await ctx.uow.games.tier(prize.tier_id)
    if tier is None:
        raise Notice("Игра не найдена.")
    return tier.game_id


async def prize_panel(ctx: Ctx, prize: GamePrize) -> Rendered:
    total, live = await chance_base(ctx.uow, await ctx.uow.games.prizes(prize.tier_id))
    own = prize.title or "нет (покажется «Пусто», «N видео», «🎟 Попытка» или «Скидка N%»)"
    translated = len(prize.titles or {})
    text = "\n".join(
        [
            "🎁 "
            + prize_line(
                prize.videos_count,
                prize.weight,
                total,
                prize.title,
                prize.tries_count,
                prize.id in live,
                prize.discount_pct,
                prize.coupon,
            ),
            f"Вес для купленных попыток: {prize.paid_weight}"
            + (" (с купленной попыткой не выпадает)" if prize.paid_weight <= 0 else ""),
            f"Своё название: {own}",
            f"Переводов названия: {translated}" if prize.title else "",
        ]
    ).strip()
    rows: Rows = [
        [
            cb("✏️ Приз", prize_cb("videos", prize.id)),
            cb("✏️ Вес", prize_cb("weight", prize.id)),
        ],
        [cb("✏️ Вес для купленных", prize_cb("paid", prize.id))],
        [cb("✏️ Название", prize_cb("title", prize.id))],
        [cb("🗑 Удалить приз", prize_cb("del", prize.id), "danger")],
        [cb("⬅️ К игре", game_cb("item", await game_id_of(ctx, prize)))],
    ]
    return panel(text, rows)


async def _item(ctx: Ctx, prize: GamePrize) -> Rendered:
    return await prize_panel(ctx, prize)


async def _videos(ctx: Ctx, prize: GamePrize) -> Rendered:
    now = videos_word(prize.videos_count, prize.tries_count, prize.discount_pct, prize.coupon)
    text = f"Что даёт приз. Сейчас: {now}\n\n{prize_how(ctx)}"
    return await ask(ctx, "prize_videos", text, prize_cb("item", prize.id), item_id=prize.id)


async def _weight(ctx: Ctx, prize: GamePrize) -> Rendered:
    text = (
        f"Вес приза. Сейчас: {prize.weight}\n\nШанс = вес / сумма весов призов, на которые хватает видео в архиве. "
        f"Пришлите целое число от 1 до {editor.WEIGHT_MAX}."
    )
    return await ask(ctx, "prize_weight", text, prize_cb("item", prize.id), item_id=prize.id)


async def _paid(ctx: Ctx, prize: GamePrize) -> Rendered:
    text = (
        f"Вес приза для купленных попыток. Сейчас: {prize.paid_weight}\n\n"
        "Купленная попытка выбирает приз по этим весам, без скрытых лимитов; игроки видят "
        "обычные шансы. 0 — с купленной попыткой приз не выпадает. У приза с весом 0 и этот вес "
        "только 0. "
        f"Пришлите целое число от {editor.PAID_WEIGHT_MIN} до {editor.PAID_WEIGHT_MAX}."
    )
    return await ask(ctx, "prize_paid_weight", text, prize_cb("item", prize.id), item_id=prize.id)


async def _title(ctx: Ctx, prize: GamePrize) -> Rendered:
    text = (
        "Название приза (сектора колеса): его видят игроки. Пишите по-русски — на остальные "
        "языки оно переведётся само. Пришлите название до 64 символов или «-», чтобы вернуть "
        "стандартное («Пусто», «N видео», «🎟 Попытка» или «Скидка N%»)."
    )
    return await ask(ctx, "prize_title", text, prize_cb("item", prize.id), item_id=prize.id)


async def _delete_ask(_ctx: Ctx, prize: GamePrize) -> Rendered:
    sure = [
        [cb("Да, удалить", prize_cb("delok", prize.id), "danger")],
        [cb("Нет", prize_cb("item", prize.id))],
    ]
    return panel("Удалить приз?", sure)


async def _delete(ctx: Ctx, prize: GamePrize) -> Rendered:
    game = await get_game(ctx, await game_id_of(ctx, prize))
    await editor.delete_prize(ctx.uow, prize)
    screen = await card_panel(ctx, game)
    screen.toast = "Приз удалён"
    return screen


Action = Callable[[Ctx, GamePrize], Awaitable[Rendered]]
ACTIONS: dict[str, Action] = {
    "videos": _videos,
    "weight": _weight,
    "paid": _paid,
    "title": _title,
    "del": _delete_ask,
    "delok": _delete,
}


async def get_prize(ctx: Ctx, prize_id: int) -> GamePrize:
    prize = await ctx.uow.games.prize(prize_id)
    if prize is None:
        raise Notice("Приз не найден.")
    return prize


@section("gprize")
async def prize_section(ctx: Ctx, data: AdmCb) -> Rendered:
    prize = await get_prize(ctx, data.item_id)
    return await ACTIONS.get(data.action, _item)(ctx, prize)
