"""Counts the plays that were asked for and not made, for the owner's report: which game, and the
word the page got («no_tries», «no_stars», «no_keys», «price_changed»; «refused» for the rest, such as
an empty archive; «failed» for a failure of ours). A tap repeated too soon (throttle.py) is not a lost
play, and it comes in floods: it is not counted. A player's refusals are counted once per cooldown."""

import json
import logging
from collections.abc import Awaitable, Callable
from functools import wraps

from aiohttp import web

from shop_bot.db.models.play_stats import GameRefusal
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now
from shop_bot.services.throttle import TooOften, cooldown
from shop_bot.webapp.keys import IS_ADMIN, UOW, USER_ID

logger = logging.getLogger(__name__)
ROOM = "room"
WORDS = frozenset(
    {
        *("no_tries", "no_stars", "no_keys", "price_changed"),
        *("not_ready", "below_min", "deposit_required", "wager_required"),  # «withdraw»
    }
)
Handler = Callable[[web.Request], Awaitable[web.Response]]


async def _game(request: web.Request, name: str | None) -> str:
    """The room, or the kind of the game the request asked to play (its body is read already)."""
    if name is not None:
        return name
    body = await request.json()
    asked = body.get("game_id") if isinstance(body, dict) else None
    if not isinstance(asked, int):
        return "unknown"
    game = await request[UOW].games.game(asked)
    return game.kind if game is not None else "unknown"


async def _count(request: web.Request, name: str | None, reason: str) -> None:
    """Never breaks the answer. The owner's own tries are left out, as from the whole report."""
    if request[IS_ADMIN]:
        return
    uow = request[UOW]
    try:
        cooldown("web_refused", request[USER_ID])
    except TooOften:
        return
    try:
        await uow.rollback()  # what the refused play had begun
        game = await _game(request, name)
        row = GameRefusal(user_id=request[USER_ID], game=game, reason=reason, created_at=utc_now())
        uow.add(row)
        await uow.commit()
    except Exception as error:
        await uow.rollback()
        logger.warning("A refused play was not counted: %s", error)


def _word(response: web.Response) -> str:
    body = json.loads(response.body) if isinstance(response.body, bytes) else {}
    word = body.get("error")
    return word if word in WORDS else "refused"


def counted(name: str | None = None) -> Callable[[Handler], Handler]:
    """Wraps a handler that plays: `name` is its game, None: the request's `game_id` says."""

    def wrap(handler: Handler) -> Handler:
        @wraps(handler)
        async def run(request: web.Request) -> web.Response:
            try:
                response = await handler(request)
            except (web.HTTPException, TooOften):
                raise
            except Notice:
                await _count(request, name, "refused")
                raise
            except Exception:
                await _count(request, name, "failed")
                raise
            if response.status >= 400:
                await _count(request, name, _word(response))
            return response

        return run

    return wrap
