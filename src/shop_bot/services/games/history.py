"""The player's history in the games Mini App (GET /api/wallet/history): the moves of the star
wallet (wallet.py) and what the plays won, newest first, a page at a time.

An item is {id, kind, amount, at} (`at`: ISO UTC with "Z"). A star move keeps its kind («topup»,
«spin», «win»; `amount` in stars, negative when spent). A play gives an item per thing it won:
«won_video» (the videos the player kept: the cards of a deck he sold are not his), «won_key» (the
keys those sold cards gave), «won_tries» (the tries of the prize) and «won_discount» (the percent). The daily streak's gift
(streak.py) counts in the same items; its stars are a star move of their own («streak»).
`id` is a string unique in the history: "m<move id>" or "p<play id>:<kind>".

`next` is the cursor of the next page, an opaque string the page sends back as `?before=`; null
when there is no more. It is "<move id>.<play id>": the next page holds the moves and the plays
older than these (0: no bound yet). A page holds up to PAGE moves and plays together."""

import heapq
import re
from itertools import islice
from typing import Any

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.room import StarMove
from shop_bot.repos.uow import Uow
from shop_bot.repos.wallet import iso
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import t

PAGE = 30
GIFT_COUPON = "gift_discount"  # its item's id alone: a play may win a discount and bring one more
CURSOR = re.compile(r"(\d{1,18})\.(\d{1,18})")  # an id fits SQLite's 64-bit integer


def parse_cursor(raw: str | None, bad: str) -> tuple[int | None, int | None]:
    """The bounds of (moves, plays) the cursor `raw` names; a malformed one is a Notice `bad`."""
    if raw is None:
        return None, None
    found = CURSOR.fullmatch(raw)
    if found is None:
        raise Notice(t(bad))
    moves, plays = (int(part) for part in found.groups())
    return moves or None, plays or None


def _won(play: GamePlay) -> list[tuple[str, int]]:
    kept = play.videos_count if play.deck_sold is None else (play.deck_kept or 0)
    gift = {play.streak_gift: play.streak_amount}
    found = [
        ("won_video", kept),
        ("won_key", (play.deck_sold or 0) + gift.get("key", 0)),
        ("won_tries", play.tries_count + gift.get("try", 0)),
        ("won_discount", play.discount_pct),
        (GIFT_COUPON, gift.get("coupon", 0)),
    ]
    return [(kind, amount) for kind, amount in found if amount > 0]


def _items(row: StarMove | GamePlay) -> list[dict[str, Any]]:
    at = iso(row.created_at)
    if isinstance(row, StarMove):
        return [{"id": f"m{row.id}", "kind": row.kind, "amount": row.amount, "at": at}]
    return [
        {
            "id": f"p{row.id}:{kind}",
            "kind": "won_discount" if kind == GIFT_COUPON else kind,
            "amount": amount,
            "at": at,
        }
        for kind, amount in _won(row)
    ]


async def history_json(
    uow: Uow, user_id: int, before: tuple[int | None, int | None]
) -> dict[str, Any]:
    """A page of the history older than the cursor's bounds `before` (parse_cursor)."""
    moves = await uow.wallet.history(user_id, before[0], PAGE + 1)
    plays = await uow.games.wins(user_id, before[1], PAGE + 1)
    # Each list stays in its own order (merge never reorders one), so a page is a head of both.
    rows: list[StarMove | GamePlay] = list(
        islice(heapq.merge(moves, plays, key=lambda r: r.created_at, reverse=True), PAGE)
    )
    used_moves = [r.id for r in rows if isinstance(r, StarMove)]
    used_plays = [r.id for r in rows if isinstance(r, GamePlay)]
    more = len(moves) + len(plays) > len(rows)
    cursor = (
        min(used_moves, default=before[0] or 0),
        min(used_plays, default=before[1] or 0),
    )
    items = [item for row in rows for item in _items(row)]
    return {"items": items, "next": f"{cursor[0]}.{cursor[1]}" if more else None}
