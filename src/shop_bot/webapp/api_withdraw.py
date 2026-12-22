"""The JSON API of the stars withdrawal (the contract is in services/games/withdraw.py).

POST /api/room/enter     {} -> {withdraw, opened_now}: the room was opened; with a key and no window
                          one starts (`opened_now` is true only then)
POST /api/withdraw       {request_id} -> {amount, stars_balance, withdraw}: the whole balance is taken
                          out; a repeat of the request_id answers the same and takes nothing more.
                          A refusal is 400 {error: "not_ready" | "below_min", message}
POST /api/withdraw/seen  {} -> {}: the window of the last day was shown in the game"""

from aiohttp import web

from shop_bot.services.errors import Notice
from shop_bot.services.games import antifraud, withdraw
from shop_bot.services.i18n import t
from shop_bot.services.lifetime import utc_now
from shop_bot.services.throttle import cooldown
from shop_bot.webapp.api import BAD_REQUEST, REQUEST_ID, body_of
from shop_bot.webapp.api_room import _open
from shop_bot.webapp.keys import BOT, CONFIG, UOW, USER_ID
from shop_bot.webapp.refused import counted


async def post_enter(request: web.Request) -> web.Response:
    await _open(request)
    await body_of(request)
    return web.json_response(await withdraw.enter(request[UOW], request[USER_ID], utc_now()))


@counted("withdraw")
async def post_withdraw(request: web.Request) -> web.Response:
    await _open(request)
    body, uow, user_id = await body_of(request), request[UOW], request[USER_ID]
    request_id = body.get("request_id")
    if not isinstance(request_id, str) or not REQUEST_ID.fullmatch(request_id):
        raise Notice(t(BAD_REQUEST))
    known = await uow.wallet.payout_by_request(request_id)
    if known is None or known.user_id != user_id:  # a replay is answered, never throttled
        cooldown("web_room", user_id)
    app = request.app
    try:
        answer = await withdraw.withdraw(uow, app[BOT], app[CONFIG], user_id, request_id, utc_now())
    except withdraw.NotReady as notice:
        return web.json_response({"error": "not_ready", "message": str(notice)}, status=400)
    except withdraw.BelowMin as notice:
        return web.json_response({"error": "below_min", "message": str(notice)}, status=400)
    except antifraud.DepositRequired as notice:
        return web.json_response({"error": "deposit_required", "message": str(notice)}, status=400)
    except antifraud.WagerRequired as notice:
        return web.json_response({"error": "wager_required", "message": str(notice)}, status=400)
    return web.json_response(answer)


async def post_seen(request: web.Request) -> web.Response:
    await _open(request)
    await body_of(request)
    await withdraw.seen(request[UOW], request[USER_ID])
    return web.json_response({})


def add_routes(app: web.Application) -> None:
    app.router.add_post("/api/room/enter", post_enter)
    app.router.add_post("/api/withdraw", post_withdraw)
    app.router.add_post("/api/withdraw/seen", post_seen)
