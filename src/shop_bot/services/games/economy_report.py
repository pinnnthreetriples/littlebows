"""The owner's «ДЕНЬГИ» tab of the Mini App's editor: what the games took and gave in the last
N days, counted from what really happened (repos/economy.py), next to the plan the editor shows
on its other tabs (economics.py).

- `money`: the stars the players bought, spent on plays and on the three chests, won in the
  room and with the jackpot, and took out; `return` is (won + jackpot) / spent on plays (the return by turnover: the stars a
  player wins and plays again are counted every time), `cash_out` is taken out / bought (what
  really left). Both are None while there is nothing to divide by. `held` and `held_out` are the
  stars on the players' balances now, `waiting` the payouts that wait for the owner now.
- `paid` and `free`: the plays on bought tries, and on free and won ones: how many, by how
  many players, what they gave, and `hit`: the share that gave anything.
- `room`: the keys spent and what a key gave on average.
- `discounts`: won in the period, and used by a paid purchase.
- `jackpot`: its wins in the period (`hits`, `paid`), and what it holds now: the pool the players
  see, the reserve for the next start, and the owner's own stars put in so far (`seeded`).

A bought try is paid with game stars (then the ledger has its «spin») or was bought as a try in
a pack: `spent` counts the first only, `paid.plays` both."""

from datetime import datetime, timedelta
from typing import Any

from shop_bot.repos.economy import Plays
from shop_bot.repos.span import Span
from shop_bot.repos.uow import Uow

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


async def report_json(uow: Uow, days: int, now: datetime) -> dict[str, Any]:
    """The report of the `days` days before `now` (naive UTC)."""
    span = Span(now - timedelta(days=days), now)
    eco = uow.economy
    moves = await eco.moves(span)
    bought, spent, won = moves.get("topup", 0), -moves.get("spin", 0), moves.get("win", 0)
    taken = await eco.paid_out(span)
    held, held_out = await eco.balances()
    payers = await eco.payers(span)
    spins, stars = await eco.room(span)
    discounts_won, discounts_used = await eco.discounts(span)
    hits, jackpot = await uow.jackpot.hits(span)
    pool, reserve, seeded = await uow.jackpot.numbers()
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
            "jackpot": jackpot,
            "return": _share(won + jackpot, spent),
            "taken": taken,
            "cash_out": _share(taken, bought),
            "waiting": await eco.waiting(),
            "held": held,
            "held_out": held_out,
        },
        "paid": _plays_json(await eco.plays(span, paid=True)),
        "free": _plays_json(await eco.plays(span, paid=False)),
        "room": {"spins": spins, "stars": stars, "average": _share(stars, spins)},
        "discounts": {"won": discounts_won, "used": discounts_used},
        "jackpot": {
            "hits": hits,
            "paid": jackpot,
            "pool": pool,
            "reserve": reserve,
            "seeded": seeded,
        },
    }
