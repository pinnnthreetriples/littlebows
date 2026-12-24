"""The whole table of «Барабаны» at once, with its switches and limits: the owner's page
(webapp/admin_reels.py). The same rules as the bot's screens (rules.py), one transaction.

The page speaks in chances, not in weights: a chance is a whole number of UNITS, so 1 is 0.001 %.
The wins alone are given, «Пусто» is the rest up to UNITS: a change of one chance moves no other.
A side (free or bought tries) whose chances stay as they are keeps its weights to the letter, also
those that do not add up to UNITS; a changed one is written whole, as units.

`judge` is `save_table` without the lock and the writing: what the page shows while its owner types
is worked out by the very code that saves."""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, replace

from shop_bot.db.models.reels import EMPTY, ReelPrize
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.reels import fund, gears, limits
from shop_bot.services.games.reels.draw import weight_of
from shop_bot.services.games.reels.economics import FREE
from shop_bot.services.games.reels.editor import (
    FIELDS,
    SETTINGS,
    Outlook,
    check_setting,
    outlook_of,
    setup_now,
    write_prize,
)
from shop_bot.services.games.reels.rules import (
    NEEDS_EMPTY,
    WHOSE,
    Setup,
    check_change,
    never,
)
from shop_bot.services.games.reels.terms import LIMITS, SWITCH, hold
from shop_bot.services.games.tries import price

UNITS = 100_000
SIDES = (FREE, BOUGHT)
SWITCHES = (SWITCH, gears.SWITCH)
KEYS = (*SWITCHES, *SETTINGS)
# About what a game star costs the shop when a player takes it out, in cents: what Telegram sells one
# for. Only the warning about the dollar price of a try is worked out from it.
STAR_CENTS = 1.5

OTHER_PRIZES = "Призы тем временем изменили в боте. Откройте страницу заново."
BAD_CHANCE = "Нельзя: шанс — от 0 до 100%."
TOO_MUCH = "Нельзя: шансы призов вместе — {sum:.3f}%, а можно не больше 100% ({whose})."

type Wins = Mapping[int, tuple[int, int]]  # a prize's id -> its chances (free, bought), in units


@dataclass(frozen=True)
class Verdict:
    """What the table and the settings would give, and whether they may be saved."""

    look: Outlook | None  # None: the chances are no table at all
    refusal: str | None
    never: dict[int, str]  # the prizes free tries cannot draw (rules.never)
    dollars: float | None  # what a try bought for dollars gives back; None: within its limit


def chances(prizes: Sequence[ReelPrize], source: str) -> dict[int, int]:
    """Each prize's chance in units; they add up to UNITS, and no chance above 0 reads as 0."""
    weights = {prize.id: weight_of(prize, source) for prize in prizes}
    total = sum(weights.values())
    if total in (0, UNITS):
        return weights
    units = {key: max(round(w * UNITS / total), 1) if w else 0 for key, w in weights.items()}
    units[max(units, key=lambda key: units[key])] += UNITS - sum(units.values())
    return units


def _side(prizes: Sequence[ReelPrize], source: str, wins: Mapping[int, int]) -> dict[int, int]:
    """The weights of one side with these chances of the wins."""
    if any(not 0 <= units <= UNITS for units in wins.values()):
        raise Notice(BAD_CHANCE)
    now = chances(prizes, source)
    if all(now[key] == units for key, units in wins.items()):
        return {prize.id: weight_of(prize, source) for prize in prizes}
    rest = UNITS - sum(wins.values())
    if rest < 0:
        raise Notice(TOO_MUCH.format(sum=(UNITS - rest) * 100 / UNITS, whose=WHOSE[source]))
    empty = next((prize.id for prize in prizes if prize.kind == EMPTY), None)
    if empty is None:
        if rest:
            raise Notice(NEEDS_EMPTY)
        return dict(wins)
    return {**wins, empty: rest}


def _table(prizes: Sequence[ReelPrize], wins: Wins) -> list[ReelPrize]:
    """Copies of the prizes, never added to the session, with the new weights."""
    if {prize.id for prize in prizes if prize.kind != EMPTY} != set(wins):
        raise Notice(OTHER_PRIZES)
    free, bought = (
        _side(prizes, source, {key: pair[n] for key, pair in wins.items()})
        for n, source in enumerate(SIDES)
    )
    return [
        ReelPrize(
            id=prize.id,
            **{field: getattr(prize, field) for field in FIELDS}
            | {"weight": free[prize.id], "paid_weight": bought[prize.id]},
        )
        for prize in prizes
    ]


def _check_settings(settings: Mapping[str, int]) -> None:
    for key, value in settings.items():
        if key not in SWITCHES:
            check_setting(key, value)


async def _plan(uow: Uow, wins: Wins, settings: Mapping[str, int]) -> tuple[Setup, Setup]:
    _check_settings(settings)
    was = await setup_now(uow)
    now = Setup(
        prizes=_table(was.prizes, wins),
        terms=replace(was.terms, gears=bool(settings.get(gears.SWITCH, was.terms.gears))),
        on=bool(settings.get(SWITCH, was.on)),
        big=settings.get(fund.BIG_STARS, was.big),
    )
    return was, now


async def save_table(uow: Uow, wins: Wins, settings: Mapping[str, int]) -> None:
    """Writes the chances of every win and those of the settings (KEYS) that are given, a switch as
    0 or 1: all of it or, refused, nothing."""
    await hold(uow)
    was, now = await _plan(uow, wins, settings)
    check_change(was, now)
    for before, after in zip(was.prizes, now.prizes, strict=True):
        new = {"weight": after.weight, "paid_weight": after.paid_weight}
        if any(getattr(before, field) != value for field, value in new.items()):
            await write_prize(uow, before, **new)
    for key, value in settings.items():
        await uow.settings.get(key, fresh=True)  # the journal tells the change from what is there
        await uow.settings.set(key, str(int(value)))


async def _dollars(uow: Uow, look: Outlook) -> float | None:
    cents, stars = await price(uow)
    back = (look.most[BOUGHT] or 0) * stars * STAR_CENTS / max(cents, 1)
    return back if back > LIMITS[BOUGHT] else None


async def judge(uow: Uow, wins: Wins, settings: Mapping[str, int]) -> Verdict:
    """What `save_table` would say, with nothing written."""
    try:
        was, now = await _plan(uow, wins, settings)
    except Notice as refused:
        return Verdict(None, str(refused), {}, None)
    refusal = None
    try:
        check_change(was, now)
    except Notice as refused:
        refusal = str(refused)
    held = await limits.caps_now(uow)
    caps = replace(held, **{n: settings[key] for n, key in limits.KEYS.items() if key in settings})
    look = outlook_of(now.prizes, now.terms)
    told = {prize.id: never(prize, now.big, caps) for prize in now.prizes}
    return Verdict(
        look, refusal, {k: why for k, why in told.items() if why}, await _dollars(uow, look)
    )
