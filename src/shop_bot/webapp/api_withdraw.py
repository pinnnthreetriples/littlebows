"""The JSON API of the stars withdrawal (the contract is in services/games/withdraw.py).

GET /api/withdraw?request_id=... -> {status, amount, stars_balance, stars_out, withdraw}: status of
                    one withdrawal request («none» when unknown or belonging to another player).
POST /api/withdraw  {request_id} -> {amount, stars_balance, stars_out, withdraw}: withdraws the
                    eligible won stars (partial up to the wagering cap if >= min); a repeat of the
                    request_id answers the same and takes nothing more, or 400 «rejected» if the
                    payout was already rejected.
                    A refusal is 400 {error: "below_min" | "deposit_required" | "wager_required"
                    | "rejected", message}."""

from aiohttp import web

from shop_bot.services.errors import Notice
from shop_bot.services.games import withdraw
from shop_bot.services.i18n import t
from shop_bot.services.lifetime import utc_now
from shop_bot.services.throttle import cooldown
from shop_bot.webapp.api import BAD_REQUEST, REQUEST_ID, body_of
from shop_bot.webapp.api_room import _open
from shop_bot.webapp.keys import BOT, CONFIG, UOW, USER_ID
from shop_bot.webapp.refusals import WITHDRAW, answer_refused


def _request_id(raw: object) -> str:
    if not isinstance(raw, str) or not REQUEST_ID.fullmatch(raw):
        raise Notice(t(BAD_REQUEST))
    return raw


async def get_withdraw(request: web.Request) -> web.Response:
    await _open(request)
    request_id = _request_id(request.query.get("request_id"))
    answer = await withdraw.status(request[UOW], request[USER_ID], request_id, utc_now())
    return web.json_response(answer)


async def post_withdraw(request: web.Request) -> web.Response:
    await _open(request)
    body, uow, user_id = await body_of(request), request[UOW], request[USER_ID]
    request_id = _request_id(body.get("request_id"))
    known = await uow.wallet.payout_by_request(request_id)
    if known is None or known.user_id != user_id:  # a replay is answered, never throttled
        cooldown("web_withdraw", user_id)
    app = request.app
    try:
        answer = await withdraw.withdraw(uow, app[BOT], app[CONFIG], user_id, request_id, utc_now())
    except Exception as error:
        return await answer_refused(request, error, WITHDRAW, "withdraw")
    return web.json_response(answer)


def add_routes(app: web.Application) -> None:
    app.router.add_get("/api/withdraw", get_withdraw)
    app.router.add_post("/api/withdraw", post_withdraw)
