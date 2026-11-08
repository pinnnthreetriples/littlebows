"""«🍀 Зона удачи»: the games, the price of a try (the same for every game), the reminder switch, and a
game's card with its prizes (a wheel sector is a prize: its videos, weight and chance)."""

from collections.abc import Awaitable, Callable

from shop_bot.db.models.games import Game
from shop_bot.handlers.admin.common import panel, section
from shop_bot.handlers.admin.game_ask import ask, chance_base, game_cb, prize_cb, prize_line
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.games import GameStats
from shop_bot.services.games import editor
from shop_bot.services.games.tries import price
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered, Rows

NO_STATS = GameStats(0, 0, 0)


async def list_panel(ctx: Ctx) -> Rendered:
    stats = await ctx.uow.games.stats()
    cents, stars = await price(ctx.uow)
    rows: Rows = []
    for game in await ctx.uow.games.games():
        mark = "✅" if game.enabled else "⛔"
        rows.append(
            [
                cb(
                    f"{mark} {game.title} · {stats.get(game.id, NO_STATS).plays} игр",
                    game_cb("item", game.id),
                )
            ]
        )
    on = await ctx.uow.settings.get_bool(editor.REMINDER)
    rows += [
        [cb(f"⭐ Цена попытки: {stars}", game_cb("price_stars"))],
        [cb(f"💲 Цена попытки: {usd(cents)}", game_cb("price_usd"))],
        [cb(f"🔔 Напоминание о бесплатной попытке: {'вкл' if on else 'выкл'}", game_cb("remind"))],
    ]
    text = (
        "🍀 Зона удачи. В каждой игре у игрока одна бесплатная попытка в день — она "
        "обновляется в 00:00 по Москве; дальше он покупает попытки, цена одна на все игры. "
        "Приз — число видео из архива или 🎟 дополнительная попытка.\n\n"
        f"Попытка: ⭐ {stars} · {usd(cents)}. Покупают пакетами по 1, 5 и 10.\n"
        "Напоминание «🍀 Бесплатная попытка снова доступна» приходит один раз в день тем, кто "
        "уже играл; каждый может отключить его у себя. Текст напоминания — в «🎨 Тексты и кнопки»."
    )
    return panel(text, rows)


def _average(videos: int, total: int) -> str:
    return f"{videos / total:.2f}" if total else "0"


async def card_panel(ctx: Ctx, game: Game) -> Rendered:
    s = (await ctx.uow.games.stats()).get(game.id, NO_STATS)
    tier = await ctx.uow.games.main_tier(game.id)
    prizes = await ctx.uow.games.prizes(tier.id)
    total, live = await chance_base(ctx.uow, prizes)
    video_cents = await ctx.uow.settings.get_int("video_price_cents")
    mean = _average(sum(p.weight * p.videos_count for p in prizes), sum(p.weight for p in prizes))
    state = "✅ включена" if game.enabled else "⛔ выключена"
    text = "\n".join(
        [
            f"🎮 {game.title} — {state}",
            f"Игр: {s.plays}, из них за купленные попытки: {s.paid_plays}. Выдано видео: {s.videos}.",
            "",
            "🎁 Призы: шанс = вес / сумма весов призов, на которые хватает видео в архиве "
            "(остальных игроки не видят). Нажмите на приз, чтобы изменить его.",
            f"В среднем за попытку: {mean} видео (по цене «🎬 Купить видео» — "
            f"{usd(round(float(mean) * video_cents))}).",
        ]
    )
    rows: Rows = [
        [cb("⛔ Выключить" if game.enabled else "✅ Включить", game_cb("toggle", game.id))],
        [cb("✏️ Название игры", game_cb("title", game.id))],
    ]
    for prize in prizes:
        line = prize_line(
            prize.videos_count,
            prize.weight,
            total,
            prize.title,
            prize.tries_count,
            prize.id in live,
        )
        rows.append([cb(line, prize_cb("item", prize.id))])
    rows.append([cb("➕ Приз", game_cb("padd", game.id), "success")])
    rows.append([cb("⬅️ К зоне удачи", game_cb("list"))])
    return panel(text, rows)


async def _toggle(ctx: Ctx, game: Game, _data: AdmCb) -> Rendered:
    await editor.set_enabled(ctx.uow, game, not game.enabled)
    screen = await card_panel(ctx, game)
    screen.toast = "Игра включена" if game.enabled else "Игра выключена"
    return screen


async def _title(ctx: Ctx, game: Game, _data: AdmCb) -> Rendered:
    text = f"Название игры. Сейчас: {game.title}\n\nПришлите новое (до 32 символов)."
    return await ask(ctx, "game_title", text, game_cb("item", game.id), game_id=game.id)


async def _prize_add(ctx: Ctx, game: Game, _data: AdmCb) -> Rendered:
    text = (
        "🎁 Новый приз. Сколько видео получит игрок? Пришлите число от 0 до 1000; "
        "0 — пустой приз («Пусто»). Или пришлите «попытка» — приз 🎟 одна дополнительная попытка."
    )
    return await ask(ctx, "prize_new_videos", text, game_cb("item", game.id), game_id=game.id)


async def _card(ctx: Ctx, game: Game, _data: AdmCb) -> Rendered:
    return await card_panel(ctx, game)


Action = Callable[[Ctx, Game, AdmCb], Awaitable[Rendered]]
ACTIONS: dict[str, Action] = {"toggle": _toggle, "title": _title, "padd": _prize_add}


async def get_game(ctx: Ctx, game_id: int) -> Game:
    return await editor.game_of(ctx.uow, game_id)


async def _settings_action(ctx: Ctx, action: str) -> Rendered | None:
    """The actions that belong to no game: the price of a try and the reminder."""
    cents, stars = await price(ctx.uow)
    cancel = game_cb("list")
    if action == "price_stars":
        text = f"Цена одной попытки в Stars. Сейчас: ⭐ {stars}\n\nПришлите целое число."
        return await ask(ctx, "try_price_stars", text, cancel)
    if action == "price_usd":
        text = f"Цена одной попытки в долларах. Сейчас: {usd(cents)}\n\nПришлите сумму: 0,5 или $1."
        return await ask(ctx, "try_price_usd", text, cancel)
    if action == "remind":
        await editor.set_reminder(ctx.uow, not await ctx.uow.settings.get_bool(editor.REMINDER))
        return await list_panel(ctx)
    return None


@section("games")
async def games_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "list":
        return await list_panel(ctx)
    own = await _settings_action(ctx, data.action)
    if own is not None:
        return own
    game = await get_game(ctx, data.item_id)
    return await ACTIONS.get(data.action, _card)(ctx, game, data)
