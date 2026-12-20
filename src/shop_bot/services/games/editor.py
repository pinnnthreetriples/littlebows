"""Editing the games: what the bot's «🎮 Игры» and the Mini App's editor both do.

Every game has the same prizes: one pool (GameRepo.main_tier), so a prize edited here changes in
all the games at once.

The rules live here, so the two cannot disagree: the pool keeps at least two sectors (the wheel's
least), while a game is enabled it keeps a prize with videos and an empty prize (a play whose
hidden limits take every other prize out falls back to it, services/games/policy.py), the name of a prize is translated by itself once it is saved, a prize gives videos, a
try or a discount on regular videos, never two of them, and a prize of weight 0 (0% on the players' wheel) has weight 0 for bought tries
too (a sector shown at 0% never comes out). While a newbies' scenario is on, the pool keeps its
prizes of the tries the scenarios give (+1, +3: services/games/scenarios.py). The wheel has
pool.WHEEL_SECTORS sectors, so the pool gets no more different prizes than that (a second prize
of a kind already there shares its sector); a pool that has more from before stays as it is and
may only shrink back.
Ranges of typed values belong to the screen that takes them."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.games import Game, GamePrize
from shop_bot.repos.uow import Uow
from shop_bot.services import auto_translate
from shop_bot.services.errors import Notice
from shop_bot.services.games import sapper, scenarios
from shop_bot.services.games.economics import check_live_rtp
from shop_bot.services.games.pool import WHEEL_SECTORS, Kind, kind_of, sectors_over
from shop_bot.services.games.prize import prize_name

MIN_SECTORS = {"wheel": 2}
WEIGHT_MIN, WEIGHT_MAX = 1, 100  # a weight reads as a percent: all the weights are about 100
PAID_WEIGHT_MIN = 0  # the weight for bought tries: 0 never comes out with a bought try
PAID_WEIGHT_MAX = 1000  # finer scale for bought tries (e.g. empty=500, 10 videos=1)
CAP_MAX = 10_000  # the hidden limits (limits.KEYS); 0 is no limit
REMINDER = "luck_reminder_enabled"
REMINDER_HOUR = "luck_reminder_hour"  # shop time, services/games/reminder.py
HOURS = range(24)
STREAK = "game_streak_bonus_enabled"  # services/games/streak.py
ONE_KIND = "Приз даёт или видео, или попытку, или скидку — что-то одно."
DISCOUNT_MIN, DISCOUNT_MAX = 1, 90  # the percent of a discount prize
DISCOUNT_RANGE = f"Скидка — целое число процентов от {DISCOUNT_MIN} до {DISCOUNT_MAX}."
NEEDS_PRIZE = "Нельзя: в включённой игре должен остаться приз с видео."
# What a sector holds: moving a prize swaps these with its neighbour.
SECTOR_FIELDS = (
    "videos_count",
    "tries_count",
    "discount_pct",
    "weight",
    "paid_weight",
    "title",
    "titles",
)
NEEDS_EMPTY = "Нельзя: в включённой игре должен остаться пустой приз («Пусто»)."
NEEDS_SCENARIO = (
    "Нельзя: приз «{name}» нужен сценариям новичков. Сначала выключите их: "
    "«📊 Статистика → 🎬 Сценарии»."
)
TOO_MANY_SECTORS = (
    "Нельзя: на колесе {count} секторов, разных призов больше не поместится. Такой же приз, "
    "как уже есть, добавить можно — он встанет в его сектор. Для нового сначала удалите "
    "или измените другой."
)
ZERO_SHOWN = (
    "Нельзя: у приза вес 0 — игроки видят шанс 0%, поэтому и вес для купленных попыток должен "
    "быть 0."
)


def _shown_weight_rule(weight: int, paid_weight: int) -> None:
    """A prize the players see at 0% never comes out with a bought try either."""
    if weight <= 0 < paid_weight:
        raise Notice(ZERO_SHOWN)


async def min_sectors(uow: Uow) -> int:
    """The fewest prizes the pool keeps: the most any game needs."""
    return max((MIN_SECTORS.get(g.kind, 1) for g in await uow.games.games()), default=1)


async def game_of(uow: Uow, game_id: int) -> Game:
    game = await uow.games.game(game_id)
    if game is None:
        raise Notice("Игра не найдена.")
    return game


async def prize_of(uow: Uow, prize_id: int) -> GamePrize:
    """A prize of the pool: the old prizes of the other games' own tiers are history only."""
    prize = await uow.games.prize(prize_id)
    if prize is None or prize.tier_id != (await uow.games.main_tier()).id:
        raise Notice("Приз не найден.")
    return prize


def _one_kind(kind: Kind) -> None:
    if sum(value > 0 for value in kind) > 1:
        raise Notice(ONE_KIND)
    if kind[2] and not DISCOUNT_MIN <= kind[2] <= DISCOUNT_MAX:
        raise Notice(DISCOUNT_RANGE)


async def _fits_wheel(uow: Uow, prize: GamePrize | None, after: Kind) -> None:
    """Refuses a change after which the pool has more different prizes than the wheel has
    sectors (`prize` None: a new prize). A pool over the limit from before may keep its prizes
    and change them in any way that does not add one more."""
    prizes = await uow.games.prizes((await uow.games.main_tier()).id)
    before = [kind_of(p) for p in prizes]
    now = [after if prize is not None and p.id == prize.id else kind_of(p) for p in prizes]
    if prize is None:
        now.append(after)
    if sectors_over(now) and len(set(now)) > len(set(before)):
        raise Notice(TOO_MANY_SECTORS.format(count=WHEEL_SECTORS))


async def _check_after(uow: Uow, prize: GamePrize, after: Kind | None) -> None:
    """Before a change, nothing written yet: while a game is enabled, the pool still has
    something to win once `prize` gives `after` (None: it is deleted). A refusal leaves the
    database as it was."""
    if not await uow.games.games(only_enabled=True):
        return
    kinds: list[Kind] = []
    for tier in await uow.games.tiers(only_enabled=True):
        for p in await uow.games.prizes(tier.id):
            kind = after if p.id == prize.id else kind_of(p)
            if kind is not None:
                kinds.append(kind)
    if not any(kind[0] > 0 for kind in kinds):
        raise Notice(NEEDS_PRIZE)
    if not any(max(kind) <= 0 for kind in kinds):  # a discount is not an empty prize
        raise Notice(NEEDS_EMPTY)


async def _keep_scenario_tries(uow: Uow, prize: GamePrize, after: Kind | None) -> None:
    """Refuses to take away a game's last prize of tries an enabled scenario gives."""
    tries = prize.tries_count
    if prize.videos_count or prize.discount_pct or not tries or after == (0, tries, 0):
        return
    if tries not in scenarios.tries_of(await uow.scenarios.scenarios(only_enabled=True)):
        return
    same = [
        p
        for p in await uow.games.prizes(prize.tier_id)
        if p.id != prize.id and kind_of(p) == (0, tries, 0)
    ]
    if not same:
        raise Notice(NEEDS_SCENARIO.format(name=prize_name(0, tries)))


def _kind_after(
    prize: GamePrize, videos: int | None, tries: int | None, discount: int | None = None
) -> Kind:
    """Setting videos, a try or a discount alone turns the prize into that kind: what was not
    asked for goes to 0."""
    asked = (videos, tries, discount)
    turns = any(asked)  # a positive value makes the prize of its kind
    new = [
        (0 if turns else now) if value is None else value
        for value, now in zip(asked, kind_of(prize), strict=True)
    ]
    return new[0], new[1], new[2]


async def add_prize(
    uow: Uow,
    videos: int,
    weight: int,
    title: str | None = None,
    tries: int = 0,
    paid_weight: int | None = None,
    discount: int = 0,
) -> GamePrize:
    """A new prize of every game; without `paid_weight` a bought try draws it with `weight`."""
    _one_kind((videos, tries, discount))
    pw = weight if paid_weight is None else paid_weight
    _shown_weight_rule(weight, pw)
    await _fits_wheel(uow, None, (videos, tries, discount))
    tier = await uow.games.main_tier()
    cand = GamePrize(
        videos_count=videos, tries_count=tries, discount_pct=discount, weight=weight, paid_weight=pw
    )
    await check_live_rtp(uow, prizes=[*await uow.games.prizes(tier.id), cand], only_when_open=True)
    return await uow.games.add_prize(tier.id, videos, weight, title, tries, paid_weight, discount)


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
    prize: GamePrize,
    videos: int | None = None,
    weight: int | None = None,
    tries: int | None = None,
    paid_weight: int | None = None,
    discount: int | None = None,
) -> None:
    """A prize gives videos, a try or a discount, never two of them. Asking for two is refused;
    setting one of them alone turns the prize into that kind, the others go to 0."""
    kind = _kind_after(prize, videos, tries, discount)
    _one_kind(kind)
    w = prize.weight if weight is None else weight
    pw = prize.paid_weight if paid_weight is None else paid_weight
    _shown_weight_rule(w, pw)
    await _keep_scenario_tries(uow, prize, kind)
    await _fits_wheel(uow, prize, kind)
    await _check_after(uow, prize, kind)  # refused before anything is written
    cand = GamePrize(
        videos_count=kind[0], tries_count=kind[1], discount_pct=kind[2], weight=w, paid_weight=pw
    )
    pool = [cand if p.id == prize.id else p for p in await uow.games.prizes(prize.tier_id)]
    await check_live_rtp(uow, prizes=pool, only_when_open=True)
    prize.videos_count, prize.tries_count, prize.discount_pct = kind
    prize.weight, prize.paid_weight = w, pw
    await uow.flush()


async def delete_prize(uow: Uow, prize: GamePrize) -> None:
    least = await min_sectors(uow)
    if len(await uow.games.prizes(prize.tier_id)) <= least:
        raise Notice(f"Нельзя: в играх должно остаться не меньше {least} призов.")
    await _keep_scenario_tries(uow, prize, None)
    await _check_after(uow, prize, None)
    pool = [p for p in await uow.games.prizes(prize.tier_id) if p.id != prize.id]
    await check_live_rtp(uow, prizes=pool, only_when_open=True)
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
    if enabled and not await uow.games.has_prized_tier():
        raise Notice("Нельзя включить: добавьте хотя бы один приз с видео.")
    if enabled and not await uow.games.has_empty_prize():
        raise Notice("Нельзя включить: добавьте пустой приз («Пусто»).")
    game.enabled = enabled


async def set_sapper(uow: Uow, enabled: bool) -> None:
    """«Сапёр для игроков» (sapper.py). Turning it on turns the game itself on too, by the rules
    of any game; turning it off leaves the game for the admins."""
    game = await uow.games.game_by_kind(sapper.KIND)
    if enabled and game is not None:
        await set_enabled(uow, game, True)
    await uow.settings.set(sapper.SWITCH, "1" if enabled else "0")


async def sapper_on(uow: Uow) -> bool:
    """Whether both of its switches let the players in (the whole game's one is apart)."""
    game = await uow.games.game_by_kind(sapper.KIND)
    return game is not None and game.enabled and await uow.settings.get_bool(sapper.SWITCH)


async def set_try_price(uow: Uow, stars: int | None = None, cents: int | None = None) -> None:
    if stars is not None:
        await check_live_rtp(uow, spin_price=stars, only_when_open=True)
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
