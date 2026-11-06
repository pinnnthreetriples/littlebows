"""A game's tier card and its prizes: weights, chances, stock and the expected prize cost."""

from collections.abc import Awaitable, Callable

from shop_bot.db.models.catalog import Product
from shop_bot.db.models.games import GamePrize, GameTier
from shop_bot.handlers.admin.common import panel, section
from shop_bot.handlers.admin.game_ask import ask, game_cb, tier_cb
from shop_bot.handlers.admin.game_pick import pick_product
from shop_bot.handlers.admin.games import card_panel, get_game
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.errors import Notice
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered, Rows


async def _stock(ctx: Ctx, product: Product) -> str:
    if product.delivery != "auto":
        return "∞"
    return str(await ctx.uow.catalog.stock_left(product.id))


async def _product(ctx: Ctx, product_id: int) -> Product:
    product = await ctx.uow.catalog.product(product_id)
    if product is None:
        raise Notice("Товар не найден.")
    return product


def _line(product: Product, weight: int, total: int, stock: str) -> str:
    chance = weight / total * 100
    return f"{product.name[:28]} · вес {weight} · {chance:.1f}% · остаток {stock}"


async def tier_panel(ctx: Ctx, tier: GameTier) -> Rendered:
    prizes = await ctx.uow.games.prizes(tier.id)
    total = sum(p.weight for p in prizes)
    state = "✅ включён" if tier.enabled else "⛔ выключен"
    lines = [f"🎚 {tier.title} — {state}", f"💵 Ставка: {usd(tier.price_cents)}", ""]
    rows: Rows = [
        [cb("⛔ Выключить" if tier.enabled else "✅ Включить", tier_cb("toggle", tier.id))],
        [
            cb("✏️ Название", tier_cb("title", tier.id)),
            cb("💵 Цена", tier_cb("price", tier.id)),
        ],
    ]
    worth = 0
    for prize in prizes:
        product = await _product(ctx, prize.product_id)
        worth += prize.weight * product.price_cents
        label = _line(product, prize.weight, total, await _stock(ctx, product))
        rows.append([cb(label, tier_cb("prize", prize.id))])
    if prizes:
        lines.append(f"💸 Средняя цена приза за игру: {usd(round(worth / total))}")
        if worth >= tier.price_cents * total:
            lines.append(
                f"⚠️ Уровень в минус: средняя цена приза {usd(round(worth / total))} "
                f"≥ ставки {usd(tier.price_cents)}"
            )
    else:
        lines.append("Призов пока нет — добавьте хотя бы один.")
    rows.append([cb("➕ Приз", tier_cb("padd", tier.id), "success")])
    rows.append([cb("🗑 Удалить уровень", tier_cb("del", tier.id), "danger")])
    rows.append([cb("⬅️ К игре", game_cb("item", tier.game_id))])
    return panel("\n".join(lines), rows)


async def prize_panel(ctx: Ctx, prize: GamePrize, tier: GameTier) -> Rendered:
    product = await _product(ctx, prize.product_id)
    total = sum(p.weight for p in await ctx.uow.games.prizes(tier.id))
    text = (
        f"🎁 {_line(product, prize.weight, total, await _stock(ctx, product))}\n"
        f"Цена товара: {usd(product.price_cents)}"
    )
    rows: Rows = [
        [cb("✏️ Вес", tier_cb("pweight", prize.id))],
        [cb("🗑 Удалить приз", tier_cb("pdel", prize.id), "danger")],
        [cb("⬅️ К уровню", tier_cb("item", tier.id))],
    ]
    return panel(text, rows)


async def _item(ctx: Ctx, tier: GameTier, _data: AdmCb) -> Rendered:
    return await tier_panel(ctx, tier)


async def _toggle(ctx: Ctx, tier: GameTier, _data: AdmCb) -> Rendered:
    tier.enabled = not tier.enabled
    screen = await tier_panel(ctx, tier)
    screen.toast = "Уровень включён" if tier.enabled else "Уровень выключен"
    return screen


async def _title(ctx: Ctx, tier: GameTier, _data: AdmCb) -> Rendered:
    text = f"Название уровня. Сейчас: {tier.title}\n\nПришлите новое (до 32 символов)."
    return await ask(ctx, "tier_title", text, tier_cb("item", tier.id), item_id=tier.id)


async def _price(ctx: Ctx, tier: GameTier, _data: AdmCb) -> Rendered:
    text = (
        f"Ставка уровня. Сейчас: {usd(tier.price_cents)}\n\nПришлите сумму в долларах: 3 или 3,50."
    )
    return await ask(ctx, "tier_price", text, tier_cb("item", tier.id), item_id=tier.id)


async def _delete_ask(_ctx: Ctx, tier: GameTier, _data: AdmCb) -> Rendered:
    sure = [
        [cb("Да, удалить", tier_cb("delok", tier.id), "danger")],
        [cb("Нет", tier_cb("item", tier.id))],
    ]
    return panel(f"Удалить уровень «{tier.title}» вместе с его призами?", sure)


async def _delete(ctx: Ctx, tier: GameTier, _data: AdmCb) -> Rendered:
    await ctx.uow.games.delete_tier(tier.id)
    return await card_panel(ctx, await get_game(ctx, tier.game_id))


async def _prize_add(ctx: Ctx, tier: GameTier, data: AdmCb) -> Rendered:
    return await pick_product(
        ctx,
        "🎁 Выберите товар-приз для уровня.",
        data.page,
        here=lambda page: tier_cb("padd", tier.id, page),
        choose=lambda pid: tier_cb("ppick", tier.id, value=str(pid)),
        back=tier_cb("item", tier.id),
    )


async def _prize_pick(ctx: Ctx, tier: GameTier, data: AdmCb) -> Rendered:
    product = await _product(ctx, int(data.value or 0))
    text = (
        f"Приз: {product.name}. Какой у него вес? Шанс = вес / сумма весов уровня.\n\n"
        "Пришлите целое число, например 30."
    )
    cancel = tier_cb("item", tier.id)
    return await ask(ctx, "prize_new_weight", text, cancel, item_id=tier.id, product_id=product.id)


Action = Callable[[Ctx, GameTier, AdmCb], Awaitable[Rendered]]
TIER_ACTIONS: dict[str, Action] = {
    "toggle": _toggle,
    "title": _title,
    "price": _price,
    "del": _delete_ask,
    "delok": _delete,
    "padd": _prize_add,
    "ppick": _prize_pick,
}


async def get_tier(ctx: Ctx, tier_id: int) -> GameTier:
    tier = await ctx.uow.games.tier(tier_id)
    if tier is None:
        raise Notice("Уровень не найден.")
    return tier


async def get_prize(ctx: Ctx, prize_id: int) -> GamePrize:
    prize = await ctx.uow.games.prize(prize_id)
    if prize is None:
        raise Notice("Приз не найден.")
    return prize


async def _prize(ctx: Ctx, prize: GamePrize, tier: GameTier, _data: AdmCb) -> Rendered:
    return await prize_panel(ctx, prize, tier)


async def _prize_weight(ctx: Ctx, prize: GamePrize, tier: GameTier, _data: AdmCb) -> Rendered:
    text = f"Вес приза. Сейчас: {prize.weight}\n\nПришлите целое число от 1 до 1000000."
    return await ask(ctx, "prize_weight", text, tier_cb("prize", prize.id), item_id=prize.id)


async def _prize_delete_ask(_ctx: Ctx, prize: GamePrize, tier: GameTier, _data: AdmCb) -> Rendered:
    sure = [
        [cb("Да, удалить", tier_cb("pdelok", prize.id), "danger")],
        [cb("Нет", tier_cb("prize", prize.id))],
    ]
    return panel("Удалить приз из уровня?", sure)


async def _prize_delete(ctx: Ctx, prize: GamePrize, tier: GameTier, _data: AdmCb) -> Rendered:
    await ctx.uow.games.delete_prize(prize.id)
    screen = await tier_panel(ctx, tier)
    screen.toast = "Приз удалён"
    return screen


PrizeAction = Callable[[Ctx, GamePrize, GameTier, AdmCb], Awaitable[Rendered]]
PRIZE_ACTIONS: dict[str, PrizeAction] = {
    "prize": _prize,
    "pweight": _prize_weight,
    "pdel": _prize_delete_ask,
    "pdelok": _prize_delete,
}


@section("gtier")
async def tier_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action in PRIZE_ACTIONS:
        prize = await get_prize(ctx, data.item_id)
        return await PRIZE_ACTIONS[data.action](
            ctx, prize, await get_tier(ctx, prize.tier_id), data
        )
    tier = await get_tier(ctx, data.item_id)
    return await TIER_ACTIONS.get(data.action, _item)(ctx, tier, data)
