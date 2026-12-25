"""Editing the games: what the bot's «🎮 Игры» and the Mini App's editor both do.

Every game has the same prizes: one pool (GameRepo.main_tier), so a prize edited here changes in
all the games at once.

The rules live here, so the two cannot disagree: the pool keeps at least two sectors (the wheel's
least), while a game is enabled it keeps a prize with videos and an empty prize (a play whose
hidden limits take every other prize out falls back to it, services/games/policy.py), the name of a prize is translated by itself once it is saved, a prize gives videos, a
try or a discount on regular videos (as chests at once, or as a 24-hour coupon), never two of
them, and a prize of weight 0 (0% on the players' wheel) has weight 0 for bought tries
too (a sector shown at 0% never comes out). While a newbies' scenario is on, the pool keeps its
prizes of the tries the scenarios give (+1, +3: services/games/scenarios.py). The wheel has
pool.WHEEL_SECTORS sectors, so the pool gets no more different prizes than that (a second prize
of a kind already there shares its sector); a pool that has more from before stays as it is and
may only shrink back.
Ranges of typed values belong to the screen that takes them."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.games import Game, GamePrize
from shop_bot.repos.games import POOL_KINDS
from shop_bot.repos.uow import Uow
from shop_bot.services import admin_journal, auto_translate
from shop_bot.services.errors import Notice
from shop_bot.services.games import prize_rules as rules
from shop_bot.services.games import sapper
from shop_bot.services.games.economics import check_live_rtp
from shop_bot.services.games.pool import sector_of
from shop_bot.services.games.prize import videos_word
from shop_bot.services.games.reels.terms import check_terms, hold

MIN_SECTORS = {"wheel": 2}
WEIGHT_MIN, WEIGHT_MAX = 1, 100  # a weight reads as a percent: all the weights are about 100
PAID_WEIGHT_MIN = 0  # the weight for bought tries: 0 never comes out with a bought try
PAID_WEIGHT_MAX = 1000  # finer scale for bought tries (e.g. empty=500, 10 videos=1)
CAP_MAX = 10_000  # the hidden limits (limits.KEYS); 0 is no limit
REMINDER = "luck_reminder_enabled"
REMINDER_HOUR = "luck_reminder_hour"  # shop time, services/games/reminder.py
HOURS = range(24)
STREAK = "game_streak_bonus_enabled"  # services/games/streak.py
# What a sector holds: moving a prize swaps these with its neighbour.
SECTOR_FIELDS = (
    "videos_count",
    "tries_count",
    "discount_pct",
    "coupon",
    "weight",
    "paid_weight",
    "title",
    "titles",
)


def _gives(prize: GamePrize) -> str:
    return videos_word(prize.videos_count, prize.tries_count, prize.discount_pct, prize.coupon)


def _terms(prize: GamePrize) -> str:
    """The prize for the admins' journal: «3 видео, вес 5, для купленных 5»."""
    return f"{_gives(prize)}, вес {prize.weight}, для купленных {prize.paid_weight}"


def _named(prize: GamePrize) -> str:
    return f"«{prize.title}»" if prize.title else _gives(prize)


def note_title(uow: Uow, prize: GamePrize, title: str | None) -> None:
    """The name an admin is about to give a prize; a new prize's name needs no row of its own."""
    target = f"{_gives(prize)}: название"
    admin_journal.changed(uow, uow.actor, "prize_edit", target, prize.title or "", title or "")


async def min_sectors(uow: Uow) -> int:
    """The fewest prizes the pool keeps: the most any game needs."""
    return max((MIN_SECTORS.get(g.kind, 1) for g in await uow.games.games()), default=1)


async def game_of(uow: Uow, game_id: int) -> Game:
    game = await uow.games.game(game_id)
    if game is None or game.kind not in POOL_KINDS:  # not of the pool this editor edits
        raise Notice("Игра не найдена.")
    return game


async def prize_of(uow: Uow, prize_id: int) -> GamePrize:
    """A prize of the pool: the old prizes of the other games' own tiers are history only."""
    prize = await uow.games.prize(prize_id)
    if prize is None or prize.tier_id != (await uow.games.main_tier()).id:
        raise Notice("Приз не найден.")
    return prize


async def add_prize(
    uow: Uow,
    videos: int,
    weight: int,
    title: str | None = None,
    tries: int = 0,
    paid_weight: int | None = None,
    discount: int = 0,
    coupon: bool = False,
) -> GamePrize:
    """A new prize of every game; without `paid_weight` a bought try draws it with `weight`.
    `coupon`: a discount comes as the 24-hour coupon, not as the chests."""
    rules.one_kind((videos, tries, discount))
    pw = weight if paid_weight is None else paid_weight
    rules.shown_weight_rule(weight, pw)
    await rules.fits_wheel(uow, None, sector_of((videos, tries, discount), coupon))
    tier = await uow.games.main_tier()
    cand = GamePrize(
        videos_count=videos, tries_count=tries, discount_pct=discount, weight=weight, paid_weight=pw
    )
    await check_live_rtp(uow, prizes=[*await uow.games.prizes(tier.id), cand], only_when_open=True)
    prize = await uow.games.add_prize(tier.id, videos, weight, title, tries, paid_weight, discount)
    prize.coupon = bool(discount and coupon)
    admin_journal.note(uow, uow.actor, "prize_add", _terms(prize))
    return prize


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
    coupon: bool | None = None,
) -> None:
    """A prize gives videos, a try or a discount, never two of them. Asking for two is refused;
    setting one of them alone turns the prize into that kind, the others go to 0. `coupon` (None:
    as it was) only holds for a discount."""
    kind = rules.kind_after(prize, videos, tries, discount)
    rules.one_kind(kind)
    sector = sector_of(kind, prize.coupon if coupon is None else coupon)
    w = prize.weight if weight is None else weight
    pw = prize.paid_weight if paid_weight is None else paid_weight
    rules.shown_weight_rule(w, pw)
    await rules.keep_scenario_tries(uow, prize, kind)
    await rules.fits_wheel(uow, prize, sector)
    await rules.check_after(uow, prize, kind)  # refused before anything is written
    cand = GamePrize(
        videos_count=kind[0], tries_count=kind[1], discount_pct=kind[2], weight=w, paid_weight=pw
    )
    pool = [cand if p.id == prize.id else p for p in await uow.games.prizes(prize.tier_id)]
    await check_live_rtp(uow, prizes=pool, only_when_open=True)
    named, before = _named(prize), _terms(prize)
    prize.videos_count, prize.tries_count, prize.discount_pct = kind
    prize.coupon = sector[1]
    prize.weight, prize.paid_weight = w, pw
    admin_journal.changed(uow, uow.actor, "prize_edit", named, before, _terms(prize))
    await uow.flush()


def write_weights(uow: Uow, prize: GamePrize, weight: int, paid_weight: int) -> None:
    """Both weights of a prize; the caller has checked them (economy_set.py)."""
    named, before = _named(prize), _terms(prize)
    prize.weight, prize.paid_weight = weight, paid_weight
    admin_journal.changed(uow, uow.actor, "prize_edit", named, before, _terms(prize))


async def delete_prize(uow: Uow, prize: GamePrize) -> None:
    least = await min_sectors(uow)
    if len(await uow.games.prizes(prize.tier_id)) <= least:
        raise Notice(f"Нельзя: в играх должно остаться не меньше {least} призов.")
    await rules.keep_scenario_tries(uow, prize, None)
    await rules.check_after(uow, prize, None)
    pool = [p for p in await uow.games.prizes(prize.tier_id) if p.id != prize.id]
    await check_live_rtp(uow, prizes=pool, only_when_open=True)
    target = f"{_named(prize)}: {_terms(prize)}" if prize.title else _terms(prize)
    await uow.games.delete_prize(prize.id)
    admin_journal.note(uow, uow.actor, "prize_delete", target)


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
    if game.enabled != enabled:
        states = ("выключена", "включена") if enabled else ("включена", "выключена")
        admin_journal.note(uow, uow.actor, "game_edit", f"«{game.title}»", *states)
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
        await hold(uow)
        await check_live_rtp(uow, spin_price=stars, only_when_open=True)
        await check_terms(uow, price=stars)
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
