"""The owner's «ДЕНЬГИ» tab of the Mini App's editor: what the games took and gave in the last
N days, counted from what really happened (repos/economy.py), next to the plan the editor shows
on its other tabs (economics.py).

- `finance`: lifetime cash and current liabilities, withdrawal behaviour in the selected period.
- `money`: `bought` is what the players paid for tries (the packs, at what they were sold for) and,
  while it was open, for the top-up; `payers` the players who paid. `account_tries` and
  `account_stars` are the tries bought with won stars and what they took: no money, in none of the
  figures about it (their plays are in `spent`). `spent` is the plays on bought
  tries at a try's price (`turnover`), `chest_tries` the tries paid for the videos of a win's
  chests, `won` the stars won in the room and in «Барабаны», every game together, `taken` those
  taken out. `return` is won / spent (the return the wheel is set by, whatever the packs'
  discounts), `cash_out` is taken out / bought (what really left). Both are None while there is
  nothing to divide by. `held` and `held_out` are the stars on the players' balances now, `waiting`
  the payouts that wait for the owner now.
- `paid` and `free`: the pool games' plays on bought tries, and on free and won ones: how many,
  by how many players, what they gave, and `hit`: the share that gave anything.
- `reels`: «Барабаны» apart: its plays (`paid_plays`: on bought tries), players, those plays at a
  try's price (`spent`, `turnover` too), the stars it gave (`won`) and `return`: what the bought
  tries won, videos too, / spent (None: nothing). Admins' spins are left out (reels/report.py).
- `room`: the keys spent and what a key gave on average.
- `discounts`: the 24-hour coupons won in the period, and used by a paid purchase.
- `gifts`: what the daily streak gave (streak.py): stars, tries, keys, coupons, and the coupons used.
- `sale`: the chests of a «Скидка» sector (sale.py): offered, those that sold anything, the videos
  and the tries they were paid with (not in `money.chest_tries`).

The admins' own plays, stars and payouts are in none of it: they only check the game."""

from dataclasses import asdict
from datetime import datetime, timedelta
from typing import Any

from shop_bot.repos.economy import Plays
from shop_bot.repos.span import Span
from shop_bot.repos.uow import Uow
from shop_bot.services.games.finance_summary import summary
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


async def turnover(uow: Uow, plays: int) -> int:
    """The stars `plays` plays on bought tries are worth, each at the price of a single try: what the
    wheel's return is counted by (economics.py). What was paid for them does not say it: a pack is
    cheaper, is paid before it is played, and a part of it goes to the videos of chests."""
    return plays * await uow.settings.get_int("game_try_price_stars")


async def _reels_json(uow: Uow, span: Span) -> dict[str, Any]:
    groups, worth, _all = await money_of(uow, span)
    paid = sum(group.spins for group in groups if group.source == BOUGHT)
    spent = await turnover(uow, paid)
    return {
        "plays": sum(group.spins for group in groups),
        "paid_plays": paid,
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
    bought = moves.get("topup", 0) + await eco.tries_sold(span)
    won = moves.get("win", 0) + moves.get("reelwin", 0)
    paid, reels = await eco.plays(span, paid=True), await _reels_json(uow, span)
    spent = await turnover(uow, paid.plays + reels["paid_plays"])
    taken = await eco.paid_out(span)
    held, held_out = await eco.balances(without)
    payers = await eco.payers(span)
    account_tries, account_stars = await eco.from_account(span)
    spins, stars = await eco.room(span)
    discounts_won, discounts_used = await eco.discounts(span)
    sale = await uow.sale.totals(span)
    return {
        "days": days,
        "finance": asdict(await summary(uow, span, now)),
        "money": {
            "bought": bought,
            "payers": payers.all,
            "new_payers": payers.new,
            "repeat_payers": payers.repeat,
            "account_tries": account_tries,
            "account_stars": account_stars,
            "spent": spent,
            "chest_tries": (await uow.chests.totals(span)).tries,
            "won": won,
            "return": _share(won, spent),
            "taken": taken,
            "cash_out": _share(taken, bought),
            "waiting": await eco.waiting(without),
            "held": held,
            "held_out": held_out,
        },
        "paid": _plays_json(paid),
        "free": _plays_json(await eco.plays(span, paid=False)),
        "reels": reels,
        "room": {"spins": spins, "stars": stars, "average": _share(stars, spins)},
        "discounts": {"won": discounts_won, "used": discounts_used},
        "gifts": await _gifts_json(uow, span),
        "sale": {key: getattr(sale, key) for key in ("given", "sold", "videos", "tries")},
    }
