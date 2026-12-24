"""The JSON API of «Барабаны» (services/games/reels). Closed (404) to the players until the owner
switches both the new game and «Барабаны» on; admins always get in.

GET  /api/reels       -> {prizes[]: kind, amount, symbol, length, rows}: what can be won, the «empty»
                      one left out, in the owner's order. The tries and the price are in /api/state.
                      choice_seconds: how long a won video waits for the choice before it burns
                      waits[]: the spins, oldest first, whose videos or chests the player left with
                      no answer (the app was closed): the same body as the spin's, shown on entry
                      with no new try. Videos wait hold.HOLD_TIMEOUT and then go to the chat, the
                      chests sale.SALE_TIMEOUT. Won tries and stars are in the balance already
POST /api/reels/spin  {request_id, pay: "stars" | null, price: the stars the page showed | null}
                      -> the body of /api/play (view.play_json) with `reels`: grid (4 rows of 4
                      symbols, top to bottom), lines[]: path (the row on each reel) and n (3 or 4
                      reels from the first; grid.py), kind (empty, stars, videos, tries, discount, coupon),
                      amount, paid (a bought try), ticket (free, bonus, bought), cost (stars paid for it).
                      The page adds them up into one `reels_visit` (events.py). `sector` is null and `product_name` says nothing of won stars. One
                      request is one spin: ten in a row are ten requests, each with its own id,
                      and a repeated id answers the same spin again

Won videos wait for the player's choice (`held`, `cards`: /api/play/choose, whose `burn` names
those shown for choice_seconds with no choice: deck.py), a discount's chests come as
`sale` (/api/play/sale), a coupon as `offer`. Refusals are those of /api/play (refusals.py)."""

import logging
from datetime import datetime
from typing import Any

from aiohttp import web
from sqlalchemy.exc import SQLAlchemyError

from shop_bot import analytics
from shop_bot.db.models.games import GamePlay
from shop_bot.services.errors import Notice
from shop_bot.services.games.daily import day_of, local_now
from shop_bot.services.games.hold import BURN_AFTER, HOLD_TIMEOUT
from shop_bot.services.games.play import result_of
from shop_bot.services.games.reels.draw import EMPTY
from shop_bot.services.games.reels.spin import NothingToWin, SpinResult, playable, spin
from shop_bot.services.games.sale import SALE_TIMEOUT
from shop_bot.services.games.spend import NoStars, NoTries, PriceChanged
from shop_bot.services.games.streak import coupon_of
from shop_bot.services.games.view import play_json
from shop_bot.services.i18n import t
from shop_bot.services.lifetime import utc_now
from shop_bot.services.throttle import cooldown
from shop_bot.webapp.api import (
    BAD_REQUEST,
    REQUEST_ID,
    _announce_later,
    _int,
    _is_replay,
    _offer,
    body_of,
)
from shop_bot.webapp.keys import CONFIG, IS_ADMIN, UOW, USER_ID
from shop_bot.webapp.refusals import refusal

logger = logging.getLogger(__name__)
REASONS: tuple[tuple[type[Exception], str], ...] = (  # the first that fits
    (PriceChanged, "price_changed"),
    (NoTries, "no_tries"),
    (NoStars, "no_stars"),
    (NothingToWin, "nothing_to_win"),
    (Notice, "refused"),
)
PAGE_TELLS = ("no_tries", "no_stars")  # the page itself sends `short_open` for these
SPIN_PAUSE = 0.5  # seconds between spins: a run of them comes faster than plays of the wheel


async def _open(request: web.Request) -> None:
    if not await playable(request[UOW], request[IS_ADMIN]):
        raise web.HTTPNotFound()


def _reason_of(error: Exception) -> str:
    return next((name for kind, name in REASONS if isinstance(error, kind)), "failed")


async def _count_refusal(request: web.Request, now: datetime, reason: str) -> None:
    """Counts a refused spin for the statistics; an admin's is a check and does not count. The
    spin has rolled everything back, so only the counter is written here."""
    if request[IS_ADMIN]:
        return
    if reason not in PAGE_TELLS:
        analytics.capture(request[USER_ID], "reels_refused", {"reason": reason})
    try:
        await request[UOW].reels.spins.refused(day_of(now), reason)
        await request[UOW].commit()
    except SQLAlchemyError as error:  # never instead of the answer itself
        await request[UOW].rollback()
        logger.warning("A refused spin was not counted: %s", error)


async def get_reels(request: web.Request) -> web.Response:
    await _open(request)
    prizes = [
        {
            "kind": prize.kind,
            "amount": prize.amount,
            "symbol": prize.symbol,
            "length": prize.length,
            "rows": prize.rows,
        }
        for prize in await request[UOW].reels.prizes.all()
        if prize.kind != EMPTY and (prize.weight or prize.paid_weight)
    ]
    return web.json_response(
        {
            "prizes": prizes,
            "choice_seconds": int(BURN_AFTER.total_seconds()),
            "waits": await _waits(request),
        }
    )


async def _waits(request: web.Request) -> list[dict[str, Any]]:
    now = utc_now()
    plays = await request[UOW].reels.spins.waiting(
        request[USER_ID], now - HOLD_TIMEOUT, now - SALE_TIMEOUT
    )
    return [await _play_body(request, play) for play in plays]


async def post_spin(request: web.Request) -> web.Response:
    await _open(request)
    body, uow, user_id = await body_of(request), request[UOW], request[USER_ID]
    request_id, pay = body.get("request_id"), body.get("pay")
    price = _int(body.get("price"), nullable=True)
    if not isinstance(request_id, str) or not REQUEST_ID.fullmatch(request_id):
        raise Notice(t(BAD_REQUEST))
    if pay not in (None, "stars"):
        raise Notice(t(BAD_REQUEST))
    if not await _is_replay(uow, user_id, request_id):  # a replay is answered, never throttled
        cooldown("web_reels", user_id, SPIN_PAUSE)
    config = request.app[CONFIG]
    now = local_now(config)
    try:
        result = await spin(
            uow,
            user_id,
            request_id,
            now,
            tz=config.tz,
            pay=pay,
            price=price,
            admin=request[IS_ADMIN],
        )
    except Exception as error:  # what is not answered here is answered by middleware.py
        await _count_refusal(request, now, _reason_of(error))
        if isinstance(error, PriceChanged | NoTries | NoStars):
            return refusal(error)
        raise
    return web.json_response(await _answer(request, result))


async def _answer(request: web.Request, result: SpinResult) -> dict[str, Any]:
    play = await request[UOW].games.play_by_id(result.play_id)
    if play is None:
        raise LookupError(f"play {result.play_id} is gone")
    if play.coupon and play.discount_pct and not result.replayed:
        _announce_later(request, request[USER_ID], play.id)
    return await _play_body(request, play)


async def _play_body(request: web.Request, play: GamePlay) -> dict[str, Any]:
    uow = request[UOW]
    made = await result_of(uow, play)
    body = await play_json(uow, made, new_game=True)
    coupon = (play.discount_pct if play.coupon else 0) or coupon_of(
        made.gift
    )  # the daily streak's gift may be one too
    body["offer"] = await _offer(request, play.id, coupon) if coupon else None
    return body


def add_routes(app: web.Application) -> None:
    app.router.add_get("/api/reels", get_reels)
    app.router.add_post("/api/reels/spin", post_spin)
