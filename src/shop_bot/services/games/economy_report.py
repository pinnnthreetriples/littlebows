"""The owner's «ДЕНЬГИ» tab of the Mini App's editor: what the games took and gave in the last
N days, counted from what really happened (repos/economy.py), next to the plan the editor shows
on its other tabs (economics.py).

- `money`: the stars the players bought, spent on plays and on the three chests, won (in the
  room and in «Барабаны», every game together) and took out; `return` is won / spent on plays
  (the return by turnover: the stars a player wins and plays again are counted every time),
  `cash_out` is taken out / bought (what really left). Both are None while there is nothing to
  divide by. `held` and `held_out` are the stars on the players' balances now, `waiting` the payouts that wait for the owner now.
- `paid` and `free`: the pool games' plays on bought tries, and on free and won ones: how many,
  by how many players, what they gave, and `hit`: the share that gave anything.
- `reels`: «Барабаны» apart: its plays (`paid_plays`: on bought tries), players, the stars
  really paid for them (`spent`; bought packs too), the stars it gave (`won`) and `return`: what the
  bought tries won, videos too, / spent (None: nothing). Admins' spins are left out (reels/report.py).
- `room`: the keys spent and what a key gave on average.
- `discounts`: the 24-hour coupons won in the period, and used by a paid purchase.
- `gifts`: what the daily streak gave (streak.py): stars, tries, keys, coupons, and the coupons used.
- `sale`: the chests of a «Скидка» sector (sale.py): offered, those that sold anything, the videos
  and the game stars (part of `money.chests`).

The admins' own plays, stars and payouts are in none of it: they only check the game.

A bought try is paid with game stars (then the ledger has its «spin») or was bought as a try in
a pack: `spent` counts the first only, `paid.plays` both."""

from datetime import datetime, timedelta
from typing import Any

from shop_bot.repos.economy import Plays
from shop_bot.repos.span import Span
from shop_bot.repos.uow import Uow
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.reels.report import money_of

DAYS = (1, 7, 30)


def _share(part: int, whole: int) -> float | None:
    return part / whole if whole > 0 else None


def _plays_json(found: Plays) -> dict[str, Any]:
    return {
        "plays": found.plays,
        "players": found.players,
        "hit": _share(found.plays - found.empty, found.plays),
        "video": found.video,
        "tries": found.tries,
        "discount": found.discount,
        "empty": found.empty,
    }


async def _reels_json(uow: Uow, span: Span) -> dict[str, Any]:
    groups, worth, _all = await money_of(uow, span)
    spent = sum(group.cost for group in groups)
    return {
        "plays": sum(group.spins for group in groups),
        "paid_plays": sum(group.spins for group in groups if group.source == BOUGHT),
        "players": await uow.reels.stats.players(span),
        "spent": spent,
        "won": sum(group.stars for group in groups),
        "return": worth / spent if spent else None,
    }


async def _gifts_json(uow: Uow, span: Span) -> dict[str, int]:
    given = await uow.economy.gifts(span)
    return {
        "stars": given.get("stars", 0),
        "tries": given.get("try", 0),
        "keys": given.get("key", 0),
        "coupons": given.get("coupon", 0),
        "used": (await uow.economy.discounts(span, gift=True))[1],
    }


async def report_json(
    uow: Uow, days: int, now: datetime, without: frozenset[int]
) -> dict[str, Any]:
    """The report of the `days` days before `now` (naive UTC); `without`: the admins."""
    span = Span(now - timedelta(days=days), now, without)
    eco = uow.economy
    moves = await eco.moves(span)
    bought, spent = moves.get("topup", 0), -moves.get("spin", 0)
    won = moves.get("win", 0) + moves.get("reelwin", 0)
    taken = await eco.paid_out(span)
    held, held_out = await eco.balances(without)
    payers = await eco.payers(span)
    spins, stars = await eco.room(span)
    discounts_won, discounts_used = await eco.discounts(span)
    sale = await uow.sale.totals(span)
    return {
        "days": days,
        "money": {
            "bought": bought,
            "payers": payers.all,
            "new_payers": payers.new,
            "repeat_payers": payers.repeat,
            "spent": spent,
            "chests": -moves.get("chests", 0),
            "won": won,
            "return": _share(won, spent),
            "taken": taken,
            "cash_out": _share(taken, bought),
            "waiting": await eco.waiting(without),
            "held": held,
            "held_out": held_out,
        },
        "paid": _plays_json(await eco.plays(span, paid=True)),
        "free": _plays_json(await eco.plays(span, paid=False)),
        "reels": await _reels_json(uow, span),
        "room": {"spins": spins, "stars": stars, "average": _share(stars, spins)},
        "discounts": {"won": discounts_won, "used": discounts_used},
        "gifts": await _gifts_json(uow, span),
        "sale": {
            "given": sale.given,
            "sold": sale.sold,
            "videos": sale.videos,
            "stars": sale.stars,
        },
    }
