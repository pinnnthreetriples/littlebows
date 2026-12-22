"""The JSON API of the gifts for the stars spent (the contract is in services/games/gifts.py).

POST /api/gift  {kind: "super" | "full"} -> {gifts}: the gift is given once; a repeat answers the
                 same. A refusal is 400 {error: "not_yet", message} or the common refusal"""

from aiohttp import web

from shop_bot.services.errors import Notice
from shop_bot.services.games import gifts
from shop_bot.services.games.deliver import send_prize
from shop_bot.services.i18n import t
from shop_bot.webapp.api import BAD_REQUEST, body_of
from shop_bot.webapp.api_room import _later, _open
from shop_bot.webapp.keys import BOT, MAKER, UOW, USER_ID


async def post_gift(request: web.Request) -> web.Response:
    await _open(request)
    kind = (await body_of(request)).get("kind")
    if kind not in gifts.KINDS:
        raise Notice(t(BAD_REQUEST))
    try:
        body, order_id = await gifts.take(request[UOW], request[USER_ID], kind)
    except gifts.NotYet as notice:
        return web.json_response({"error": "not_yet", "message": str(notice)}, status=400)
    if order_id is not None:  # the videos go to the chat, away from the answer
        _later(request, send_prize(request.app[BOT], request.app[MAKER], order_id))
    return web.json_response({"gifts": body})


def add_routes(app: web.Application) -> None:
    app.router.add_post("/api/gift", post_gift)
