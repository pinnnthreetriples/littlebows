"""Editing the games: what the bot's «🎮 Игры» and the Mini App's editor both do.

The rules live here, so the two cannot disagree: a wheel keeps at least two sectors, an enabled
game keeps a prize with videos and an empty prize (a play whose hidden limits take every other
prize out falls back to it, services/games/policy.py), the name of a prize is translated by itself once it is saved, a prize gives videos or a
try, never both, and a prize of weight 0 (0% on the players' wheel) has weight 0 for bought tries
too (a sector shown at 0% never comes out). While a newbies' scenario is on, a game keeps its prizes
of the tries the scenarios give (+1, +3: services/games/scenarios.py).
Ranges of typed values belong to the screen that takes them."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.games import Game, GamePrize
from shop_bot.repos.uow import Uow
from shop_bot.services import auto_translate
from shop_bot.services.errors import Notice
from shop_bot.services.games import scenarios
from shop_bot.services.games.prize import prize_name

MIN_SECTORS = {"wheel": 2}
WEIGHT_MIN, WEIGHT_MAX = 1, 100  # a weight reads as a percent: all the weights are about 100
PAID_WEIGHT_MIN = 0  # the weight for bought tries: 0 never comes out with a bought try
CAP_MAX = 10_000  # the hidden limits (limits.KEYS); 0 is no limit
REMINDER = "luck_reminder_enabled"
REMINDER_HOUR = "luck_reminder_hour"  # shop time, services/games/reminder.py
HOURS = range(24)
STREAK = "game_streak_bonus_enabled"  # services/games/streak.py
ONE_KIND = "Приз даёт или видео, или попытку — не оба сразу."
NEEDS_PRIZE = "Нельзя: в включённой игре должен остаться приз с видео."
# What a sector holds: moving a prize swaps these with its neighbour.
SECTOR_FIELDS = ("videos_count", "tries_count", "weight", "paid_weight", "title", "titles")
NEEDS_EMPTY = "Нельзя: в включённой игре должен остаться пустой приз («Пусто»)."
NEEDS_SCENARIO = (
    "Нельзя: приз «{name}» нужен сценариям новичков. Сначала выключите их: "
    "«📊 Статистика → 🎬 Сценарии»."
)
ZERO_SHOWN = (
    "Нельзя: у приза вес 0 — игроки видят шанс 0%, поэтому и вес для купленных попыток должен "
    "быть 0."
)


def _shown_weight_rule(weight: int, paid_weight: int) -> None:
    """A prize the players see at 0% never comes out with a bought try either."""
    if weight <= 0 < paid_weight:
        raise Notice(ZERO_SHOWN)


def min_sectors(game: Game) -> int:
    return MIN_SECTORS.get(game.kind, 1)


async def game_of(uow: Uow, game_id: int) -> Game:
    game = await uow.games.game(game_id)
    if game is None:
        raise Notice("Игра не найдена.")
    return game


async def prize_of(uow: Uow, prize_id: int) -> tuple[Game, GamePrize]:
    prize = await uow.games.prize(prize_id)
    tier = await uow.games.tier(prize.tier_id) if prize else None
    if prize is None or tier is None:
        raise Notice("Приз не найден.")
    return await game_of(uow, tier.game_id), prize


Kind = tuple[int, int]  # what a prize gives: (videos, tries)


async def _check_after(uow: Uow, game: Game, prize: GamePrize, after: Kind | None) -> None:
    """Before a change, nothing written yet: an enabled game still has something to win once
    `prize` gives `after` (None: it is deleted). A refusal leaves the database as it was."""
    if not game.enabled:
        return
    kinds: list[Kind] = []
    for tier in await uow.games.tiers(game.id, only_enabled=True):
        for p in await uow.games.prizes(tier.id):
            kind = after if p.id == prize.id else (p.videos_count, p.tries_count)
            if kind is not None:
                kinds.append(kind)
    if not any(videos > 0 for videos, _ in kinds):
        raise Notice(NEEDS_PRIZE)
    if not any(videos <= 0 and tries <= 0 for videos, tries in kinds):
        raise Notice(NEEDS_EMPTY)


async def _keep_scenario_tries(uow: Uow, prize: GamePrize, after: Kind | None) -> None:
    """Refuses to take away a game's last prize of tries an enabled scenario gives."""
    tries = prize.tries_count
    if prize.videos_count or not tries or after == (0, tries):
        return
    if tries not in scenarios.tries_of(await uow.scenarios.scenarios(only_enabled=True)):
        return
    same = [
        p
        for p in await uow.games.prizes(prize.tier_id)
        if p.id != prize.id and (p.videos_count, p.tries_count) == (0, tries)
    ]
    if not same:
        raise Notice(NEEDS_SCENARIO.format(name=prize_name(0, tries)))


def _kind_after(prize: GamePrize, videos: int | None, tries: int | None) -> Kind:
    """Setting videos or a try alone turns the prize into that kind: the other one goes to 0."""
    new_videos, new_tries = prize.videos_count, prize.tries_count
    if videos is not None:
        new_videos = videos
        if videos > 0 and tries is None:
            new_tries = 0
    if tries is not None:
        new_tries = tries
        if tries > 0 and videos is None:
            new_videos = 0
    return new_videos, new_tries


async def add_prize(
    uow: Uow,
    game: Game,
    videos: int,
    weight: int,
    title: str | None = None,
    tries: int = 0,
    paid_weight: int | None = None,
) -> GamePrize:
    """A new prize; without `paid_weight` a bought try draws it with `weight`."""
    if videos > 0 and tries > 0:
        raise Notice(ONE_KIND)
    _shown_weight_rule(weight, weight if paid_weight is None else paid_weight)
    tier = await uow.games.main_tier(game.id)
    return await uow.games.add_prize(tier.id, videos, weight, title, tries, paid_weight)


async def set_title(
    uow: Uow,
    maker: async_sessionmaker | None,
    config: Settings,
    prize: GamePrize,
    title: str | None,
) -> None:
    """The prize's own Russian name (None: «Пусто» / «N видео» again). The old translations go
    with the old name and the new one is translated in the background after the commit."""
    prize.title, prize.titles = title, {}
    await uow.flush()
    if title:
        auto_translate.queue(uow, maker, config, "prize", prize.id)


async def edit_prize(
    uow: Uow,
    game: Game,
    prize: GamePrize,
    videos: int | None = None,
    weight: int | None = None,
    tries: int | None = None,
    paid_weight: int | None = None,
) -> None:
    """A prize gives videos or a try, never both. Asking for both is refused; setting one of them
    alone turns the prize into that kind (videos or a try), the other one goes to 0."""
    if videos and tries:
        raise Notice(ONE_KIND)
    _shown_weight_rule(
        prize.weight if weight is None else weight,
        prize.paid_weight if paid_weight is None else paid_weight,
    )
    kind = _kind_after(prize, videos, tries)
    await _keep_scenario_tries(uow, prize, kind)
    await _check_after(uow, game, prize, kind)  # refused before anything is written
    prize.videos_count, prize.tries_count = kind
    if weight is not None:
        prize.weight = weight
    if paid_weight is not None:
        prize.paid_weight = paid_weight
    await uow.flush()


async def delete_prize(uow: Uow, game: Game, prize: GamePrize) -> None:
    tier = await uow.games.main_tier(game.id)
    if len(await uow.games.prizes(tier.id)) <= min_sectors(game):
        raise Notice(f"Нельзя: в игре должно остаться не меньше {min_sectors(game)} призов.")
    await _keep_scenario_tries(uow, prize, None)
    await _check_after(uow, game, prize, None)
    await uow.games.delete_prize(prize.id)


async def move_prize(uow: Uow, prize: GamePrize, step: int) -> None:
    """Moves the sector one place up (-1) or down (+1) the list. A sector is the prize's place
    by id, so two neighbours swap what they hold; at the end of the list nothing moves."""
    prizes = await uow.games.prizes(prize.tier_id)
    at = next(i for i, p in enumerate(prizes) if p.id == prize.id)
    if not 0 <= at + step < len(prizes):
        return
    other = prizes[at + step]
    mine = {f: getattr(prize, f) for f in SECTOR_FIELDS}
    for f in SECTOR_FIELDS:
        setattr(prize, f, getattr(other, f))
    for f, value in mine.items():
        setattr(other, f, value)
    await uow.flush()


async def set_enabled(uow: Uow, game: Game, enabled: bool) -> None:
    if enabled and not await uow.games.has_prized_tier(game.id):
        raise Notice("Нельзя включить: добавьте хотя бы один приз с видео.")
    if enabled and not await uow.games.has_empty_prize(game.id):
        raise Notice("Нельзя включить: добавьте пустой приз («Пусто»).")
    game.enabled = enabled


async def set_try_price(uow: Uow, stars: int | None = None, cents: int | None = None) -> None:
    if stars is not None:
        await uow.settings.set("game_try_price_stars", str(stars))
    if cents is not None:
        await uow.settings.set("game_try_price_cents", str(cents))


async def set_reminder(uow: Uow, enabled: bool) -> None:
    await uow.settings.set(REMINDER, "1" if enabled else "0")


async def set_reminder_hour(uow: Uow, hour: int) -> None:
    """The hour of the shop day (Moscow time) the reminders start from."""
    if hour not in HOURS:
        raise Notice("Час напоминания — целое число от 0 до 23.")
    await uow.settings.set(REMINDER_HOUR, str(hour))


async def set_streak(uow: Uow, enabled: bool) -> None:
    await uow.settings.set(STREAK, "1" if enabled else "0")
