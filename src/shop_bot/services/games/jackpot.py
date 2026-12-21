"""The progressive jackpot: a share of every play paid with game stars goes into one pool the
players see, and such a play may win all of it.

Only a play that game stars were taken for counts: it pays the fee and it alone can win. A free
play, a won try and a try bought in a pack neither pay nor win, so keys and free tries cannot be
saved up for a big pool.

    fee = the play's price × fee_pct / 100, rounded to a whole star
    of the fee, reserve_pct % go to the reserve while it is smaller than `seed`; the rest, and
    what does not fit under `cap`, the other way
    the play wins the whole pool with the chance 1 / odds, if the pool is at least `least`
    after a win the pool starts again from the reserve: min(seed, reserve)

So pool + reserve = what the owner put in + the fees − the wins: a win is paid with what was
collected and neither number goes below zero. The owner's own stars go in once, when the jackpot
is first turned on (`seed`; `seeded` in the row counts them). With an empty reserve the pool
after a win starts small and cannot be won until it is `least` again.

A win goes to the stars that can be taken out, as a win of the room does (ledger kind «jackpot»);
a winner without a withdrawal window gets one from that moment (withdraw.py)."""

import random
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from shop_bot.db.models.room import StarMove
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice

ENABLED = "jackpot_enabled"
KEYS = {
    "fee_pct": "jackpot_fee_pct",
    "odds": "jackpot_odds",
    "seed": "jackpot_seed",
    "least": "jackpot_min",
    "cap": "jackpot_cap",
    "reserve_pct": "jackpot_reserve_pct",
}
# What the owner may set: (least, most).
RANGES = {
    "fee_pct": (1, 20),
    "odds": (10, 1_000_000),
    "seed": (0, 100_000),
    "least": (1, 100_000),
    "cap": (1, 1_000_000),
    "reserve_pct": (0, 50),
}
CAP_UNDER_MIN = "Нельзя: потолок джекпота меньше порога, с которого он разыгрывается."


@dataclass(frozen=True)
class Rules:
    enabled: bool
    fee_pct: int
    odds: int
    seed: int
    least: int
    cap: int
    reserve_pct: int

    def fee(self, stars: int) -> int:
        """The fee of a play that costs `stars`, rounded to a whole star."""
        return (stars * self.fee_pct + 50) // 100

    def add(self, pool: int, reserve: int, fee: int) -> tuple[int, int]:
        """(pool, reserve) with `fee` put in."""
        aside = fee * self.reserve_pct // 100 if reserve < self.seed else 0
        pool, reserve = pool + fee - aside, reserve + aside
        over = max(0, pool - self.cap)
        return pool - over, reserve + over

    def restart(self, reserve: int) -> tuple[int, int]:
        """(pool, reserve) after a win: the pool starts from what the reserve has."""
        start = min(self.seed, reserve)
        return start, reserve - start


async def rules(uow: Uow) -> Rules:
    found = await uow.settings.many([ENABLED, *KEYS.values()])
    numbers = {name: int(found[key]) for name, key in KEYS.items()}
    return Rules(enabled=found[ENABLED] == "1", **numbers)


async def charge(
    uow: Uow, user: User, stars: int, now: datetime, rng: random.Random
) -> StarMove | None:
    """A play took `stars` game stars from `user`: its fee goes in, and it may win the pool.
    Returns the ledger row of the win (its `ref` is for the caller to set to the play), None when
    it won nothing. In the play's transaction, under the plays' lock."""
    rule = await rules(uow)
    if not rule.enabled or stars <= 0:
        return None
    row = await uow.jackpot.row()
    row.pool, row.reserve = rule.add(row.pool, row.reserve, rule.fee(stars))
    if row.pool < rule.least or rng.randrange(rule.odds) != 0:
        return None
    won = row.pool
    row.pool, row.reserve = rule.restart(row.reserve)
    move = await uow.wallet.change(user.id, won, "jackpot")
    if move is not None and user.withdraw_started_at is None:
        user.withdraw_started_at, user.withdraw_seen, user.withdraw_notified = now, False, False
    return move


async def shown(uow: Uow) -> dict[str, int] | None:
    """What the players see: the pool, and from how much it can be won; None while it is off."""
    rule = await rules(uow)
    if not rule.enabled:
        return None
    return {"pool": await uow.jackpot.pool(), "min": rule.least}


async def play_fields(uow: Uow, won: int) -> dict[str, Any]:
    """While the jackpot is on, a play says what it won of it on top of its prize (`jackpot`, 0:
    nothing) and what the pool is after it (`jackpot_pool`: {pool, min}); off: no fields."""
    pot = await shown(uow)
    return {} if pot is None else {"jackpot": won, "jackpot_pool": pot}


async def editor_json(uow: Uow) -> dict[str, Any]:
    rule = await rules(uow)
    pool, reserve, seeded = await uow.jackpot.numbers()
    numbers = {name: getattr(rule, name) for name in KEYS}
    return {
        "enabled": rule.enabled,
        **numbers,
        "pool": pool,
        "reserve": reserve,
        "seeded": seeded,
        "ranges": {name: list(span) for name, span in RANGES.items()},
    }


async def set_enabled(uow: Uow, enabled: bool) -> None:
    """Turns the jackpot on or off. The first time it is turned on with nothing collected, the
    owner's `seed` starts the pool. Off keeps the pool and the reserve for the next time."""
    if enabled:
        rule, row = await rules(uow), await uow.jackpot.row()
        if row.pool == 0 and row.reserve == 0 and row.seeded == 0 and rule.seed > 0:
            row.pool, row.seeded = min(rule.seed, rule.cap), min(rule.seed, rule.cap)
    await uow.settings.set(ENABLED, "1" if enabled else "0")


async def set_number(uow: Uow, name: str, value: int) -> None:
    """One of the owner's numbers (RANGES); the caller checked its range."""
    now = await rules(uow)
    after = {key: getattr(now, key) for key in KEYS} | {name: value}
    if after["cap"] < after["least"]:
        raise Notice(CAP_UNDER_MIN)
    await uow.settings.set(KEYS[name], str(value))
