"""The JSON API of «Барабаны» (services/games/reels). 404 while the whole new game is closed to the
player; the reels alone have a switch of their own, and with it off (admins always get in) GET says
`open` false, a new spin is refused, and what was spun before is still answered.

GET  /api/reels       -> {open, prizes[]: kind, amount, symbol (s1 to s8), length, rows, free, bought: what
                      can be won, the «empty» one left out, in the owner's order, and its chance with a
                      free or won try and with a bought one, 0 to 1, before the limits and the gears.
                      Closed: none. The tries and the price are in /api/state.
                      choice_seconds: how long a won video waits for the choice before it burns
                      waits[]: the spins, oldest first, whose videos or chests the player left with
                      no answer (the app was closed): the same body as the spin's, shown on entry
                      with no new try, closed or not. Videos wait hold.HOLD_TIMEOUT and then go to
                      the chat, the chests sale.SALE_TIMEOUT. Won tries and stars are in the balance
                      gears: {round, all, step} | null: a round of «Лови шестерёнки» offered and not used
                      yet: the spin that offered it, the gears in it, the percent points each adds
                      gears_next: how many spins at least until a round may be offered, 1 is the next
                      one; null while the gears are off or the reels closed
                      last: the request_id of his latest spin, closed or not (null: none), by which a
                      page whose answer was lost knows whether that spin was made}
POST /api/reels/spin  {request_id, pay: "stars" | null, price: the stars the page showed (with `pay`),
                      round, caught (0 to 8): the round of gears this spin uses, both or neither}
                      -> the body of /api/play (view.play_json) with `reels`: grid (4 rows of 4
                      symbols, top to bottom), lines[]: path (the row on each reel) and n (3 or 4
                      reels from the first; grid.py), kind (empty, stars, videos, tries, discount, coupon),
                      amount, paid (a bought try), ticket (free, bonus, bought), cost (stars paid for it),
                      gears: offered (after this spin), used (caught in the round it used, or null),
                      added (they brought the prize), next (`gears_next` as it is now, in every answer
                      with a spin). Won stars add `withdraw` and `opened_now`, as a spin of
                      the secret room does (withdraw.py).
                      The page adds them up into one `reels_visit` (events.py). `sector` is null and
                      `product_name` says nothing of won stars. One request is one spin: ten in a row
                      are ten requests, each with its own id, and a repeated id answers the same spin
                      again, with the balances of now

Won videos wait for the player's choice (`held`, `cards`: /api/play/choose, whose `burn` names
those shown for choice_seconds with no choice: deck.py), a discount's chests come as
`sale` (/api/play/sale), a coupon as `offer`. The refusals are in refusals.py."""

import logging
from datetime import datetime
from typing import Any

from aiohttp import web
from sqlalchemy.exc import SQLAlchemyError

from shop_bot import analytics
from shop_bot.db.models.games import GamePlay
from shop_bot.services.errors import Notice
from shop_bot.services.games import new_game
from shop_bot.services.games.daily import day_of, local_now
from shop_bot.services.games.hold import BURN_AFTER
from shop_bot.services.games.play import result_of
from shop_bot.services.games.reels import gears
from shop_bot.services.games.reels.spin import SpinResult, playable, spin
from shop_bot.services.games.reels.view import gears_json, prizes_json, waits
from shop_bot.services.games.streak import coupon_of
from shop_bot.services.games.view import play_json
from shop_bot.services.games.withdraw import withdraw_json
from shop_bot.services.i18n import t
from shop_bot.services.lifetime import utc_now
from shop_bot.services.throttle import TooOften, cooldown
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
from shop_bot.webapp.refusals import SPIN, refusal

logger = logging.getLogger(__name__)
PAGE_TELLS = ("no_tries", "no_stars")  # the page itself sends `short_open` for these
SPIN_PAUSE = 0.5  # seconds between spins: a run of them comes faster than plays of the wheel


async def _game_open(request: web.Request) -> None:
    if not await new_game.is_open(request[UOW], request[IS_ADMIN]):
        raise web.HTTPNotFound()


def _reason_of(error: Exception) -> str:
    known = SPIN.get(type(error)) if isinstance(error, Notice) else None
    return known[0] if known else "refused" if isinstance(error, Notice) else "failed"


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
    await _game_open(request)
    uow, user_id = request[UOW], request[USER_ID]
    on = await playable(uow, request[IS_ADMIN])
    left = await gears.spins_left(uow, user_id) if on else None
    waiting = await waits(uow, user_id, utc_now())
    return web.json_response(
        {
            "open": on,
            "prizes": prizes_json(await uow.reels.prizes.all()) if on else [],
            "choice_seconds": int(BURN_AFTER.total_seconds()),
            "waits": [await _play_body(request, play, left) for play in waiting],
            "gears": await gears_json(uow, user_id) if on else None,
            "gears_next": left,
            "last": await uow.reels.spins.last_request(user_id),
        }
    )


def _catch(body: dict[str, Any]) -> gears.Catch | None:
    """The round the spin uses and the gears caught in it: both, or neither."""
    round_, caught = (_int(body.get(key), nullable=True) for key in ("round", "caught"))
    if round_ is None and not caught:
        return None
    if round_ is None or caught is None or not 0 <= caught <= gears.ALL:
        raise Notice(t(BAD_REQUEST))
    return gears.Catch(round_, caught)


async def post_spin(request: web.Request) -> web.Response:
    await _game_open(request)
    body, uow, user_id = await body_of(request), request[UOW], request[USER_ID]
    request_id, pay, catch = body.get("request_id"), body.get("pay"), _catch(body)
    price = _int(body.get("price"), nullable=True)
    if not isinstance(request_id, str) or not REQUEST_ID.fullmatch(request_id):
        raise Notice(t(BAD_REQUEST))
    if pay not in (None, "stars") or (pay == "stars" and price is None):
        raise Notice(t(BAD_REQUEST))  # stars are never taken at a price the page did not show
    if not await _is_replay(uow, user_id, request_id):  # a replay is answered, never throttled
        try:
            cooldown("web_reels", user_id, SPIN_PAUSE)
        except TooOften as notice:
            return refusal(notice, SPIN)
    now = local_now(request.app[CONFIG])
    try:
        result = await spin(
            uow,
            user_id,
            request_id,
            now,
            tz=request.app[CONFIG].tz,
            pay=pay,
            price=price,
            admin=request[IS_ADMIN],
            catch=catch,
        )
    except Exception as error:  # what is not answered here is answered by middleware.py
        await _count_refusal(request, now, _reason_of(error))
        if isinstance(error, Notice) and type(error) in SPIN:
            return refusal(error, SPIN)
        raise
    return web.json_response(await _answer(request, result))


async def _answer(request: web.Request, result: SpinResult) -> dict[str, Any]:
    uow, user_id = request[UOW], request[USER_ID]
    play = await uow.games.play_by_id(result.play_id)
    if play is None:
        raise LookupError(f"play {result.play_id} is gone")
    if play.coupon and play.discount_pct and not result.replayed:
        _announce_later(request, user_id, play.id)
    on = await playable(uow, request[IS_ADMIN])  # a repeat is answered while they are closed too
    left = await gears.spins_left(uow, user_id) if on else None
    body = await _play_body(request, play, left)
    if result.kind == "stars":  # they can be taken out: the first ones start the window
        body["withdraw"] = await withdraw_json(uow, await uow.users.get(user_id), utc_now())
        body["opened_now"] = result.opened_now
    return body


async def _play_body(request: web.Request, play: GamePlay, left: int | None) -> dict[str, Any]:
    """The body of a spin; `left`: gears.spins_left, None while the reels are closed to him."""
    uow = request[UOW]
    made = await result_of(uow, play)
    body = await play_json(uow, made, new_game=True)
    body["reels"]["gears"]["next"] = left
    coupon = (play.discount_pct if play.coupon else 0) or coupon_of(
        made.gift
    )  # the daily streak's gift may be one too
    body["offer"] = await _offer(request, play.id, coupon) if coupon else None
    return body


def add_routes(app: web.Application) -> None:
    app.router.add_get("/api/reels", get_reels)
    app.router.add_post("/api/reels/spin", post_spin)
