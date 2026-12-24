"""The player's history in the games Mini App (GET /api/wallet/history): the moves of the star
wallet (wallet.py), the tries bought and what the plays won, newest first, a page at a time.

An item is {id, kind, amount, at} (`at`: ISO UTC with "Z"). A star move keeps its kind («topup»,
«spin», «win»; `amount` in stars, negative when spent). A play gives an item per thing it won:
«won_video» (the videos the player kept: the cards of a deck he sold are not his), «won_key» (the
keys those sold cards gave), «won_tries» (the tries of the prize) and «won_discount» (the percent); one whose chests
sold videos also gives «chest_tries» (the tries paid for them, negative). The daily streak's gift
(streak.py) is an item of its own of the same kinds with `gift` true; its stars are a star move («streak»).
A paid pack of tries is «bought_tries» (`amount`: the tries); one bought with the game's stars is a star move («tries»).
`id` is a string unique in the history: "m<move id>", "p<play id>:<kind>" or "i<invoice id>".

`next` is the cursor of the next page, an opaque string the page sends back as `?before=`; null
when there is no more. It is "<move id>.<play id>.<invoice id>": the next page holds what is
older than these (0: no bound yet). A page holds up to PAGE of them together."""

import heapq
import re
from itertools import islice
from typing import Any

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import StarMove
from shop_bot.repos.uow import Uow
from shop_bot.repos.wallet import iso
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import t

PAGE = 30
GIFTS = {
    "key": "won_key",
    "try": "won_tries",
    "coupon": "won_discount",
}  # a gift of the streak → its item's kind
CURSOR = re.compile(r"(\d{1,18})\.(\d{1,18})\.(\d{1,18})")  # an id fits SQLite's 64-bit integer


Bounds = tuple[int | None, int | None, int | None]


def parse_cursor(raw: str | None, bad: str) -> Bounds:
    """The bounds of (moves, plays, invoices) the cursor `raw` names; a malformed one is a Notice `bad`."""
    if raw is None:
        return None, None, None
    found = CURSOR.fullmatch(raw)
    if found is None:
        raise Notice(t(bad))
    moves, plays, invoices = (int(part) or None for part in found.groups())
    return moves, plays, invoices


def _won(play: GamePlay, paid: int) -> list[dict[str, Any]]:
    """`paid`: the tries paid for the videos of the play's chests."""
    kept = play.videos_count if play.deck_sold is None else (play.deck_kept or 0)
    found = [
        ("won_video", kept),
        ("won_key", play.deck_sold or 0),
        ("won_tries", play.tries_count),
        ("won_discount", play.discount_pct),
    ]
    items = [
        {"id": f"p{play.id}:{kind}", "kind": kind, "amount": amount}
        for kind, amount in found
        if amount > 0
    ]
    if paid:
        items.append({"id": f"p{play.id}:chest_tries", "kind": "chest_tries", "amount": -paid})
    if play.streak_gift in GIFTS:
        kind = GIFTS[play.streak_gift]
        items.append(
            {"id": f"p{play.id}:gift", "kind": kind, "amount": play.streak_amount, "gift": True}
        )
    return items


def _items(row: StarMove | GamePlay | Invoice, chests: dict[int, int]) -> list[dict[str, Any]]:
    at = iso(row.created_at)
    if isinstance(row, StarMove):
        return [{"id": f"m{row.id}", "kind": row.kind, "amount": row.amount, "at": at}]
    if isinstance(row, Invoice):
        return [{"id": f"i{row.id}", "kind": "bought_tries", "amount": row.item, "at": at}]
    return [{**won, "at": at} for won in _won(row, chests.get(row.id, 0))]


async def history_json(uow: Uow, user_id: int, before: Bounds) -> dict[str, Any]:
    """A page of the history older than the cursor's bounds `before` (parse_cursor)."""
    moves = await uow.wallet.history(user_id, before[0], PAGE + 1)
    plays = await uow.games.wins(user_id, before[1], PAGE + 1)
    bought = await uow.invoices.bought_tries(user_id, before[2], PAGE + 1)
    # Each list stays in its own order (merge never reorders one), so a page is a head of all.
    rows: list[StarMove | GamePlay | Invoice] = list(
        islice(heapq.merge(moves, plays, bought, key=lambda r: r.created_at, reverse=True), PAGE)
    )
    more = len(moves) + len(plays) + len(bought) > len(rows)
    cursor = [
        min((r.id for r in rows if isinstance(r, kind)), default=bound or 0)
        for kind, bound in zip((StarMove, GamePlay, Invoice), before, strict=True)
    ]
    chests = await uow.chests.paid_tries([r.id for r in rows if isinstance(r, GamePlay)])
    items = [item for row in rows for item in _items(row, chests)]
    return {"items": items, "next": ".".join(map(str, cursor)) if more else None}
