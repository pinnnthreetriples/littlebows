"""What the owner's page «БАРАБАНЫ» of the Mini App shows (webapp/admin_reels.py). The bodies are
built here, the numbers come from table.py (the chances and what they give), fund.py and report.py.

A chance goes out as a whole number of table.UNITS, a share as 0..1. The admins' spins are in no
number and in no list: they only check the game. So little happened that chance decides more than
the table does -> `early`: a prize that should have come fewer than FEW times, a share worked out
from fewer than MANY spins."""

import re
from collections.abc import Mapping
from datetime import UTC, datetime, timedelta
from typing import Any

from shop_bot.db.models.reels import EMPTY
from shop_bot.repos.list_rows import SpinRow
from shop_bot.repos.span import Span
from shop_bot.repos.uow import Uow
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.reels import fund, table
from shop_bot.services.games.reels.economics import FREE, Average
from shop_bot.services.games.reels.editor import Outlook
from shop_bot.services.games.reels.names import SYMBOL_NAMES
from shop_bot.services.games.reels.report import Drawn, Figures, figures, money_of
from shop_bot.services.games.reels.rules import AMOUNTS
from shop_bot.services.games.reels.terms import LIMITS, SLACK, terms_now
from shop_bot.services.games.tries import price

WEEK = timedelta(days=7)
FEW, MANY = 5, 1_000
PAGE = 20  # spins in one answer
ORDER = (*AMOUNTS, EMPTY)


def as_page(refusal: str) -> str:
    """A refusal of the rules with its numbers as the page writes them: they say «42.6%», as the
    screens of the bot do, and the page «42,6 %»."""
    return re.sub(r"(?<=\d)%", "\N{NO-BREAK SPACE}%", re.sub(r"(?<=\d)\.(?=\d)", ",", refusal))


def _side_json(look: Outlook, spin: Average, source: str) -> dict[str, Any]:
    most, limit = look.most[source], LIMITS[source]
    return {
        "hit": spin.hit,
        "back": look.plain[source],
        "most": most,
        "limit": limit,
        "over": most is None or most > limit + SLACK,
    }


def verdict_json(verdict: table.Verdict) -> dict[str, Any]:
    """`sides`: what a try of each kind gives on average and how often it wins anything; `most`: with
    all the gears in every spin, which is what the limit is for. None: won tries would never end."""
    look = verdict.look
    return {
        "sides": look
        and {
            FREE: _side_json(look, look.free, FREE),
            BOUGHT: _side_json(look, look.bought, BOUGHT),
        },
        "refusal": verdict.refusal and as_page(verdict.refusal),
        "never": {str(key): why for key, why in verdict.never.items()},
        "dollars": verdict.dollars,
    }


async def _settings_json(uow: Uow) -> dict[str, bool | int]:
    switches = {key: await uow.settings.get_bool(key) for key in table.SWITCHES}
    return switches | {key: await uow.settings.get_int(key) for key in table.SETTINGS}


async def _week_json(uow: Uow, now: datetime, without: frozenset[int]) -> dict[str, Any]:
    """The last 7 days: spins with free and won tries and with bought ones, the stars paid for them
    and what all of them gave, a video at what a key of the secret room gave on average then."""
    groups, _worth, given = await money_of(uow, Span(now - WEEK, now, without))
    bought = sum(group.spins for group in groups if group.source == BOUGHT)
    return {
        "free": sum(group.spins for group in groups) - bought,
        "bought": bought,
        "income": sum(group.cost for group in groups),
        "given": round(given),
    }


async def table_json(uow: Uow, now: datetime, without: frozenset[int]) -> dict[str, Any]:
    """`now`: naive UTC; `without`: the admins."""
    prizes = await uow.reels.prizes.all()
    free, bought = (table.chances(prizes, source) for source in table.SIDES)
    verdict = await table.judge(uow, table.wins_of(prizes), {})
    terms, (cents, _stars) = await terms_now(uow), await price(uow)
    return {
        "units": table.UNITS,
        "prizes": [
            {
                "id": prize.id,
                "kind": prize.kind,
                "amount": prize.amount,
                "symbol": SYMBOL_NAMES.get(prize.symbol or ""),
                "length": prize.length,
                "rows": prize.rows,
                "free": free[prize.id],
                "bought": bought[prize.id],
            }
            for prize in prizes
        ],
        "settings": await _settings_json(uow),
        "ranges": table.SETTINGS,
        "verdict": verdict_json(verdict),
        "terms": {"price": terms.price, "cents": cents, "key_stars": terms.key_stars},
        "fund": await fund.raw(uow),
        "week": await _week_json(uow, now, without),
    }


def _spin_json(spun: SpinRow) -> dict[str, Any]:
    return {
        "id": spun.play_id,
        "at": int(spun.at.replace(tzinfo=UTC).timestamp()),
        "player": spun.who.label,
        "ticket": spun.source,
        "kind": spun.kind,
        "amount": spun.amount,
        "cost": spun.cost,
        "gears": spun.gears,
        "added": spun.added,
    }


async def spins_json(uow: Uow, before: int | None, without: frozenset[int]) -> dict[str, Any]:
    """A page of the latest spins; `next` is the `before` of the one after it, None at the end."""
    found = await uow.reels.spins.latest(before, PAGE + 1, without)
    more = found[PAGE - 1].play_id if len(found) > PAGE else None
    return {"spins": [_spin_json(spun) for spun in found[:PAGE]], "next": more}


def _drawn_json(drawn: Drawn) -> dict[str, Any]:
    came = sum(count for count, _plan in drawn.by.values())
    plan = sum(expected for _count, expected in drawn.by.values())
    named = {"kind": drawn.kind, "amount": drawn.amount}
    return named | {"came": came, "plan": plan, "early": plan < FEW}


def _hits_json(found: Figures) -> dict[str, Any]:
    wins = [drawn for drawn in found.prizes if drawn.kind != EMPTY]
    planned = sum(plan for drawn in wins for _count, plan in drawn.by.values())
    return {
        "fact": sum(tries.hits for tries in found.tries.values()) / found.spins,
        "plan": planned / found.spins,
        "early": found.spins < MANY,
    }


def _back_json(found: Figures) -> dict[str, Any] | None:
    """What a bought try gave back, a share of its price."""
    if found.fact is None or found.plan is None:
        return None
    return {
        "fact": found.fact.rate,
        "plan": found.plan.rate,
        "stray": found.stray,
        "early": found.tries[BOUGHT].spins < MANY,
    }


async def report_json(
    uow: Uow, days: int, now: datetime, without: frozenset[int]
) -> Mapping[str, Any]:
    """The last `days` days before `now` (naive UTC)."""
    found = await figures(uow, Span(now - timedelta(days=days), now, without))
    bought = found.tries[BOUGHT].spins if BOUGHT in found.tries else 0
    order = sorted(found.prizes, key=lambda one: (ORDER.index(one.kind), one.amount))
    return {
        "days": days,
        "players": found.players,
        "spins": found.spins,
        "bought": bought,
        "hits": _hits_json(found) if found.spins else None,
        "back": _back_json(found),
        "prizes": [_drawn_json(drawn) for drawn in order],
    }
