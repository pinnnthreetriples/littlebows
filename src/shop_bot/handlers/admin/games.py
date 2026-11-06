"""«🎮 Игры»: the list of games and a game's card (title, switch, free prize, stats, tiers)."""

from collections.abc import Awaitable, Callable

from shop_bot.db.models.games import Game
from shop_bot.handlers.admin.common import home, panel, section
from shop_bot.handlers.admin.game_ask import ask, game_cb, prizes_word, tier_cb
from shop_bot.handlers.admin.game_pick import pick_product
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.games import GameStats
from shop_bot.services.errors import Notice
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered, Rows

NO_STATS = GameStats(0, 0, 0)


async def list_panel(ctx: Ctx) -> Rendered:
    stats = await ctx.uow.games.stats()
    rows: Rows = []
    for game in await ctx.uow.games.games():
        s = stats.get(game.id, NO_STATS)
        mark = "✅" if game.enabled else "⛔"
        label = f"{mark} {game.title} · {s.plays} игр · выручка {usd(s.revenue_cents)}"
        rows.append([cb(label, game_cb("item", game.id))])
    rows.append([cb("⬅️ В админку", home())])
    text = (
        "🎮 Игры — за ставку игрок получает товар из магазина. У каждой игры есть уровни "
        "со своей ставкой и набором призов, а ещё одна бесплатная попытка на игрока."
    )
    return panel(text, rows)


async def _free_name(ctx: Ctx, game: Game) -> str:
    if game.free_product_id is None:
        return "не задан"
    product = await ctx.uow.catalog.product(game.free_product_id)
    return "не задан" if product is None else product.name


async def card_panel(ctx: Ctx, game: Game) -> Rendered:
    s = (await ctx.uow.games.stats()).get(game.id, NO_STATS)
    free = await _free_name(ctx, game)
    state = "✅ включена" if game.enabled else "⛔ выключена"
    text = "\n".join(
        [
            f"🎮 {game.title} — {state}",
            f"🎁 Бесплатный приз: {free}",
            "",
            "📊 Статистика",
            f"Игр: {s.plays}",
            f"Выручка: {usd(s.revenue_cents)}",
            f"Призы (по цене магазина): {usd(s.prize_cost_cents)}",
            f"Маржа: {usd(s.revenue_cents - s.prize_cost_cents)}",
        ]
    )
    rows: Rows = [
        [cb("⛔ Выключить" if game.enabled else "✅ Включить", game_cb("toggle", game.id))],
        [cb("✏️ Название", game_cb("title", game.id))],
        [cb(f"🎁 Бесплатный приз: {free}", game_cb("free", game.id))],
    ]
    for tier, prizes in await ctx.uow.games.tiers_with_prizes(game.id):
        mark = "" if tier.enabled else "⛔ "
        label = f"{mark}{tier.title} · {usd(tier.price_cents)} · {prizes_word(len(prizes))}"
        rows.append([cb(label, tier_cb("item", tier.id))])
    rows.append([cb("➕ Уровень", game_cb("tadd", game.id), "success")])
    rows.append([cb("⬅️ К играм", game_cb("list"))])
    return panel(text, rows)


async def _toggle(ctx: Ctx, game: Game, _data: AdmCb) -> Rendered:
    if not game.enabled:
        tiers = await ctx.uow.games.tiers_with_prizes(game.id)
        playable = any(tier.enabled and prizes for tier, prizes in tiers)
        if not playable and game.free_product_id is None:
            raise Notice(
                "Нельзя включить: нет ни одного включённого уровня с призами "
                "и не задан бесплатный приз."
            )
    game.enabled = not game.enabled
    screen = await card_panel(ctx, game)
    screen.toast = "Игра включена" if game.enabled else "Игра выключена"
    return screen


async def _title(ctx: Ctx, game: Game, _data: AdmCb) -> Rendered:
    text = f"Название игры. Сейчас: {game.title}\n\nПришлите новое (до 32 символов)."
    return await ask(ctx, "game_title", text, game_cb("item", game.id), game_id=game.id)


async def _free(ctx: Ctx, game: Game, data: AdmCb) -> Rendered:
    extra: Rows = []
    if game.free_product_id is not None:
        extra.append([cb("🚫 Убрать бесплатный приз", game_cb("freeclear", game.id))])
    return await pick_product(
        ctx,
        "🎁 Выберите товар — бесплатный приз первой попытки каждого игрока.",
        data.page,
        here=lambda page: game_cb("free", game.id, page),
        choose=lambda pid: game_cb("freeset", game.id, value=str(pid)),
        back=game_cb("item", game.id),
        extra=extra,
    )


async def _free_set(ctx: Ctx, game: Game, data: AdmCb) -> Rendered:
    product = await ctx.uow.catalog.product(int(data.value or 0))
    if product is None:
        raise Notice("Товар не найден.")
    game.free_product_id = product.id
    return await card_panel(ctx, game)


async def _free_clear(ctx: Ctx, game: Game, _data: AdmCb) -> Rendered:
    game.free_product_id = None
    return await card_panel(ctx, game)


async def _tier_add(ctx: Ctx, game: Game, _data: AdmCb) -> Rendered:
    text = "Новый уровень. Как он называется? Например: Бронза (до 32 символов)."
    return await ask(ctx, "tier_new_title", text, game_cb("item", game.id), game_id=game.id)


async def _card(ctx: Ctx, game: Game, _data: AdmCb) -> Rendered:
    return await card_panel(ctx, game)


Action = Callable[[Ctx, Game, AdmCb], Awaitable[Rendered]]
ACTIONS: dict[str, Action] = {
    "toggle": _toggle,
    "title": _title,
    "free": _free,
    "freeset": _free_set,
    "freeclear": _free_clear,
    "tadd": _tier_add,
}


async def get_game(ctx: Ctx, game_id: int) -> Game:
    game = await ctx.uow.games.game(game_id)
    if game is None:
        raise Notice("Игра не найдена.")
    return game


@section("games")
async def games_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "list":
        return await list_panel(ctx)
    game = await get_game(ctx, data.item_id)
    return await ACTIONS.get(data.action, _card)(ctx, game, data)
