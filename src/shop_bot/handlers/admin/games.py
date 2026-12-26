"""«🍀 Зона удачи»: the games, the price of a try (the same for every game), the reminder (switch and
hour), the daily streak's gifts, and a game's card with its prizes (a wheel sector is a prize: its videos, weight and chance)."""

from collections.abc import Awaitable, Callable
from datetime import UTC, datetime

from shop_bot.db.models.games import Game, GamePrize
from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.admin.game_ask import (
    ask,
    chance_base,
    game_cb,
    prize_cb,
    prize_how,
    prize_line,
)
from shop_bot.handlers.admin.game_chests import ACTIONS as CHEST_ACTIONS
from shop_bot.handlers.admin.game_chests import chests_action, chests_block
from shop_bot.handlers.admin.game_limits import ask_cap, limits_block
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.list_rows import GameStats
from shop_bot.services import admins
from shop_bot.services.games import editor, new_game, streak, tries_for_stars
from shop_bot.services.games.daily import day_of, local_now
from shop_bot.services.games.economics import check_live_rtp, economics
from shop_bot.services.games.limits import Moment
from shop_bot.services.games.reminder import reminder_hour
from shop_bot.services.games.tries import price
from shop_bot.services.pricing import usd
from shop_bot.services.render import BtnSpec, Rendered, Rows

NO_STATS = GameStats()
OPEN_NEW = "🎮 Открыть игру (проверка)"
# the owner's check also shows the newcomer's tutorial, once per device (players never get this)
LOOK = "?intro=1"


async def _game_rows(ctx: Ctx) -> Rows:
    own = await admins.own(ctx.uow, ctx.config)
    stats = await ctx.uow.games.stats(own)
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
    return rows


async def list_panel(ctx: Ctx) -> Rendered:
    cents, stars = await price(ctx.uow)
    rows = await _game_rows(ctx)
    on = await ctx.uow.settings.get_bool(editor.REMINDER)
    hour = await reminder_hour(ctx.uow)
    bonus = await ctx.uow.settings.get_bool(editor.STREAK)
    fresh = await ctx.uow.settings.get_bool(new_game.SWITCH)
    account = await ctx.uow.settings.get_bool(tries_for_stars.SWITCH)
    main = admins.is_main(ctx.config, ctx.user_id)
    if main:  # another admin reads the prices in the text
        rows.append([cb(f"⭐ Цена попытки: {stars}", game_cb("price_stars"))])
        rows.append([cb(f"💲 Цена попытки: {usd(cents)}", game_cb("price_usd"))])
        rows.append(
            [cb(f"💰 Попытки со счёта: {'вкл' if account else 'выкл'}", game_cb("account"))]
        )
    rows += [
        [cb(f"🔔 Напоминание о бесплатной попытке: {'вкл' if on else 'выкл'}", game_cb("remind"))],
        [cb(f"🕚 Время напоминания: с {hour}:00", game_cb("remind_hour"))],
        [cb(f"🔥 Подарки за дни подряд: {'вкл' if bonus else 'выкл'}", game_cb("streak"))],
        [cb(f"🎡 Игра для всех: {'вкл' if fresh else 'выкл'}", game_cb("new_game"))],
    ]
    if ctx.config.webapp_url:  # the owner tries it before the players get it
        rows.append([BtnSpec(OPEN_NEW, web_app=new_game.url(ctx.config.webapp_url) + LOOK)])
    rows.append([cb("🎰 Барабаны", adm("reels"))])  # it has prizes of its own (reels.py)
    waiting = f"💸 Выплаты звёзд: ждут {await ctx.uow.payout_lists.waiting()}"
    if main:
        rows.append([cb(waiting, adm("payouts"))])
    chest_line, chest_rows = await chests_block(ctx)
    if not main:
        chest_line += f"\n{waiting} — их отправляет главный админ."
    limit_lines, limit_rows = await limits_block(ctx)
    rows += chest_rows + limit_rows
    text = (
        "🍀 Зона удачи. У игрока одна бесплатная попытка в день — она обновляется в 00:00 по "
        "Москве; дальше он покупает попытки. "
        "Приз — число видео из архива или 🎟 дополнительная попытка.\n\n"
        f"Попытка: ⭐ {stars} · {usd(cents)}. Наборы: 1, 5, 10, 25, 50 и 100, чем больше, тем дешевле.\n"
        f"💰 Попытки со счёта: {'можно' if account else 'нельзя'} купить за выигранные и подаренные "
        "звёзды. Для вывода и подарков такая покупка не считается.\n"
        f"Напоминание «🍀 Бесплатная попытка снова доступна» приходит один раз в день, с {hour}:00 "
        "по Москве, тем, кто уже играл и сегодня ещё не играл бесплатно; каждый может отключить "
        "его у себя. Текст напоминания — в «🎨 Тексты и кнопки».\n"
        "🎡 Игра для всех: пока выключена она или само колесо, кнопка «Играть» показывает игрокам "
        "экран «Идут технические работы» (его текст — в «🎨 Тексты и кнопки»), и в «Сапёра» с "
        "«Барабанами» тоже не войти. Администраторы открывают игру всегда.\n"
        f"{chest_line}\n"
    )
    return panel(text + await _streak_line(ctx) + "\n\n" + "\n".join(limit_lines), rows)


async def _streak_line(ctx: Ctx) -> str:
    """The daily streak: what it gives, and its numbers (services/games/streak.py)."""
    week_ago = Moment.at(datetime.now(UTC), ctx.config.tz).week_ago
    s = await streak.stats(ctx.uow, day_of(local_now(ctx.config)), week_ago)
    return (
        "🔥 Кто играет бесплатно несколько дней подряд, каждый день получает подарок: 10 звёзд, "
        "15 звёзд, попытка, купон 25%, попытка, 25 звёзд, ключ, дальше по кругу. "
        f"Серия от {streak.ACTIVE} дней сейчас у игроков: {s.active}; попыток за серии за 7 дней: "
        f"{s.tries}."
    )


def _average_lines(prizes: list[GamePrize], video_cents: int) -> list[str]:
    """What a play and a free try give on average (services/games/economics.py), before the
    hidden limits, and what a bought try gives by the weights for bought tries."""
    e, paid = economics(prizes), economics(prizes, paid=True).videos_per_play
    lines = [
        f"В среднем за попытку: {e.videos_per_play:.2f} видео (по цене «🎬 Купить видео» — "
        f"{usd(round(e.videos_per_play * video_cents))}), без учёта скрытых лимитов.",
        f"За купленную попытку (по весам для купленных): {paid:.2f} видео "
        f"({usd(round(paid * video_cents))}).",
    ]
    if e.tries_per_play:
        lines.append(f"Выигранных попыток за попытку: {e.tries_per_play:.2f}.")
    if e.videos_per_free_try is None:
        lines.append(
            "⚠️ Попытка в среднем выигрывает не меньше одной попытки: цепочка выигранных "
            "попыток не кончается. Уменьшите вес призов-попыток."
        )
    elif e.tries_per_play:
        lines.append(
            f"С выигранными попытками одна бесплатная попытка даёт в среднем "
            f"{e.videos_per_free_try:.2f} видео ({usd(round(e.videos_per_free_try * video_cents))}), "
            "без учёта скрытых лимитов."
        )
    return lines


async def _actual_line(ctx: Ctx, game: Game, own: frozenset[int]) -> str:
    """What free and won plays of the game really gave in the last 7 days, the limits included."""
    week_ago = Moment.at(datetime.now(UTC), ctx.config.tz).week_ago
    plays, videos = await ctx.uow.game_limits.watched_plays(week_ago, game.id, own)
    if not plays:
        return "За 7 дней бесплатных и выигранных игр не было."
    return (
        f"На деле за 7 дней, со скрытыми лимитами: {videos / plays:.2f} видео за бесплатную или "
        f"выигранную игру ({videos} видео за {plays} игр)."
    )


def _plays_lines(s: GameStats) -> list[str]:
    return [
        f"Игр: {s.plays} — бесплатных: {s.free_plays}, за выигранные и подаренные попытки: "
        f"{s.bonus_plays}, за купленные: {s.bought_plays}.",
        f"Выдано видео: {s.videos} — за бесплатные: {s.free_videos}, за выигранные: "
        f"{s.bonus_videos}, за купленные: {s.bought_videos}.",
    ]


async def card_panel(ctx: Ctx, game: Game) -> Rendered:
    own = await admins.own(ctx.uow, ctx.config)
    s = (await ctx.uow.games.stats(own)).get(game.id, NO_STATS)
    tier = await ctx.uow.games.main_tier()
    prizes = await ctx.uow.games.prizes(tier.id)
    total, live = await chance_base(ctx.uow, prizes)
    video_cents = await ctx.uow.settings.get_int("video_price_cents")
    state = "✅ включена" if game.enabled else "⛔ выключена"
    won, used = (await ctx.uow.discounts.won_totals(own)).get(game.id, (0, 0))
    text = "\n".join(
        [
            f"🎮 {game.title} — {state}",
            *_plays_lines(s),
            *([f"Скидок выиграно: {won}, использовано при покупке: {used}."] if won else []),
            "",
            "🎁 Призы общие для всех игр: правка здесь меняет их в каждой игре. "
            "Шанс = вес / сумма весов призов, на которые хватает видео в архиве "
            "(остальных игроки не видят). Нажмите на приз, чтобы изменить его.",
            *_average_lines(prizes, video_cents),
            await _actual_line(ctx, game, own),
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
            prize.discount_pct,
            prize.coupon,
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
    text = f"🎁 Новый приз. Что получит игрок?\n\n{prize_how(ctx)}"
    return await ask(ctx, "prize_new_videos", text, game_cb("item", game.id), game_id=game.id)


async def _card(ctx: Ctx, game: Game, _data: AdmCb) -> Rendered:
    return await card_panel(ctx, game)


Action = Callable[[Ctx, Game, AdmCb], Awaitable[Rendered]]
ACTIONS: dict[str, Action] = {"toggle": _toggle, "title": _title, "padd": _prize_add}


async def get_game(ctx: Ctx, game_id: int) -> Game:
    return await editor.game_of(ctx.uow, game_id)


# The owner's switches on the «🍀 Зона удачи» screen: action -> the setting it turns on and off.
SWITCHES = {
    "remind": editor.REMINDER,
    "streak": editor.STREAK,
    "new_game": new_game.SWITCH,
    "account": tries_for_stars.SWITCH,
}


async def _questions(ctx: Ctx) -> dict[str, tuple[str, str]]:
    """The typed settings: action -> (the input that takes the answer, the question)."""
    cents, stars = await price(ctx.uow)
    hour = await reminder_hour(ctx.uow)
    return {
        "price_stars": (
            "try_price_stars",
            f"Цена одной попытки в Stars. Сейчас: ⭐ {stars}\n\nПришлите целое число.",
        ),
        "price_usd": (
            "try_price_usd",
            f"Цена одной попытки в долларах. Сейчас: {usd(cents)}\n\nПришлите сумму: 0,5 или $1.",
        ),
        "remind_hour": (
            "reminder_hour",
            f"С какого часа по Москве слать напоминание. Сейчас: с {hour}:00\n\n"
            "Пришлите число от 0 до 23.",
        ),
    }


async def _settings_action(ctx: Ctx, action: str) -> Rendered | None:
    """The actions that belong to no game: the price of a try, the reminder, the streak, the
    hidden limits."""
    if action in SWITCHES:
        key = SWITCHES[action]
        turning_on = not await ctx.uow.settings.get_bool(key)
        if action == "new_game" and turning_on:
            await check_live_rtp(ctx.uow)
        await ctx.uow.settings.set(key, "1" if turning_on else "0")
        return await list_panel(ctx)
    questions = await _questions(ctx)
    if action in questions:
        name, text = questions[action]
        return await ask(ctx, name, text, game_cb("list"))
    return await ask_cap(ctx, action)


@section("games")
async def games_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "list":
        return await list_panel(ctx)
    if data.action in CHEST_ACTIONS:
        return await chests_action(ctx, data) or await list_panel(ctx)
    own = await _settings_action(ctx, data.action)
    if own is not None:
        return own
    game = await get_game(ctx, data.item_id)
    return await ACTIONS.get(data.action, _card)(ctx, game, data)
