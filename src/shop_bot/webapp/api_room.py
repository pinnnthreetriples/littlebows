"""The JSON API of the secret room and the star wallet (the games' deck of won videos, the newbie's
chests, the chests of a «Скидка» sector, keys, the star wheel, topping up, the history). The
contract is in services/games/deck.py, chests.py, sale.py, room.py, wallet.py and history.py."""

import asyncio
import logging
from collections.abc import Coroutine
from typing import Any

from aiohttp import web

from shop_bot.services.checkout import open_invoice
from shop_bot.services.errors import Notice
from shop_bot.services.games import chest_rest, chests, new_game, sale
from shop_bot.services.games.deck import choose, deliver
from shop_bot.services.games.deliver import send_prize
from shop_bot.services.games.history import history_json, parse_cursor
from shop_bot.services.games.room import NoKeys, spin
from shop_bot.services.games.tries import KEY as TRIES
from shop_bot.services.games.wallet import KEY
from shop_bot.services.i18n import t
from shop_bot.services.lifetime import utc_now
from shop_bot.services.throttle import cooldown
from shop_bot.webapp.api import BAD_REQUEST, PAY_METHODS, REQUEST_ID, _int, _offer, body_of
from shop_bot.webapp.events import screen
from shop_bot.webapp.keys import BOT, CONFIG, IS_ADMIN, MAKER, STARS, TASKS, UOW, USER_ID
from shop_bot.webapp.refused import ROOM, counted

logger = logging.getLogger(__name__)


async def _open(request: web.Request) -> None:
    """While the owner's switch is off a player gets 404 here (services/games/new_game.py)."""
    if not await new_game.is_open(request[UOW], request[IS_ADMIN]):
        raise web.HTTPNotFound()


def _report(task: asyncio.Task[None]) -> None:
    if not task.cancelled() and task.exception() is not None:
        logger.error("Delivery of a chosen deck failed", exc_info=task.exception())


async def post_choose(request: web.Request) -> web.Response:
    """The player's choice for a deck: the cards to sell (the rest are kept)."""
    await _open(request)
    body, uow, user_id = await body_of(request), request[UOW], request[USER_ID]
    play_id, sell = _int(body.get("play_id")), body.get("sell")
    if play_id is None or not isinstance(sell, list):
        raise Notice(t(BAD_REQUEST))
    cards = [_int(card) for card in sell]
    answer, fresh = await choose(
        uow, user_id, play_id, [c for c in cards if c is not None], utc_now()
    )
    if fresh:  # the kept videos go to the chat, away from the answer
        app = request.app
        task = asyncio.create_task(deliver(app[BOT], app[MAKER], app[CONFIG].tz, user_id, play_id))
        app[TASKS].add(task)
        task.add_done_callback(app[TASKS].discard)
        task.add_done_callback(_report)
    return web.json_response(answer)


async def post_chest(request: web.Request) -> web.Response:
    """The newbie's choice of the chests: `action` «one» (with `chest` 0..2), «all» or «sell»;
    after «one», «rest» (buy the two others) or «skip» (chest_rest.py)."""
    await _open(request)
    body, uow, user_id = await body_of(request), request[UOW], request[USER_ID]
    play_id, action = _int(body.get("play_id")), body.get("action")
    opened = _int(body.get("chest"), nullable=True)
    if play_id is None or action not in chests.ACTIONS + chest_rest.ACTIONS:
        raise Notice(t(BAD_REQUEST))
    try:
        if action in chest_rest.ACTIONS:
            return await _rest(request, play_id, action)
        answer, fresh = await chests.choose(uow, user_id, play_id, action, opened, utc_now())
    except chests.NoStars as notice:  # the page offers to top up and asks again
        return web.json_response({"error": "no_stars", "message": str(notice)}, status=400)
    if fresh:  # the kept videos go to the chat, then the newbie's offer
        _later(
            request,
            deliver(request.app[BOT], request.app[MAKER], request.app[CONFIG].tz, user_id, play_id),
        )
    # the scenario ended at the play: the offer as the play's own answer gives it (the lobby's badge)
    return web.json_response(answer | {"offer": await _offer(request, play_id)})


async def _rest(request: web.Request, play_id: int, action: str) -> web.Response:
    answer, sent = await chest_rest.choose(
        request[UOW], request[USER_ID], play_id, action, utc_now()
    )
    if sent is not None:  # the two bought videos go to the chat
        _later(request, send_prize(request.app[BOT], request.app[MAKER], sent))
    return web.json_response(answer)


async def post_sale(request: web.Request) -> web.Response:
    """The chests of a «Скидка» sector (sale.py): `action` «one» (with `chest` 0..2), «all», then
    «rest» after «one», or «skip» (the player closed them). Too few stars: error "no_stars", the
    page offers to top up and asks again."""
    await _open(request)
    body, uow, user_id = await body_of(request), request[UOW], request[USER_ID]
    play_id, action = _int(body.get("play_id")), body.get("action")
    chest = _int(body.get("chest"), nullable=True)
    if play_id is None or action not in sale.ACTIONS:
        raise Notice(t(BAD_REQUEST))
    try:
        answer, sent = await sale.choose(uow, user_id, play_id, action, chest, utc_now())
    except sale.NoStars as notice:
        return web.json_response({"error": "no_stars", "message": str(notice)}, status=400)
    if sent is not None:  # the bought videos go to the chat
        _later(request, send_prize(request.app[BOT], request.app[MAKER], sent))
    return web.json_response(answer)


def _later(request: web.Request, job: Coroutine[Any, Any, None]) -> None:
    app = request.app
    task = asyncio.create_task(job)
    app[TASKS].add(task)
    task.add_done_callback(app[TASKS].discard)
    task.add_done_callback(_report)


@counted(ROOM)
async def post_spin(request: web.Request) -> web.Response:
    """One spin of the star wheel for a key."""
    await _open(request)
    body, uow, user_id = await body_of(request), request[UOW], request[USER_ID]
    request_id = body.get("request_id")
    if not isinstance(request_id, str) or not REQUEST_ID.fullmatch(request_id):
        raise Notice(t(BAD_REQUEST))
    known = await uow.wallet.spin_by_request(request_id)
    if known is None or known.user_id != user_id:  # a replay is answered, never throttled
        cooldown("web_room", user_id)
    try:
        return web.json_response(await spin(uow, user_id, request_id, admin=request[IS_ADMIN]))
    except NoKeys as notice:  # the page tells to sell a video for a key
        return web.json_response({"error": "no_keys", "message": str(notice)}, status=400)


async def post_buy_tries(request: web.Request) -> web.Response:
    """The link to pay for a pack of tries with the chosen method; the page opens it inside
    Telegram, and the tries arrive when the payment is settled."""
    body, uow, user_id = await body_of(request), request[UOW], request[USER_ID]
    count, method = _int(body.get("count")), body.get("method")
    if count is None or not isinstance(method, str):
        raise Notice(t(BAD_REQUEST))
    cooldown("web_buy", user_id)
    app = request.app
    invoice = await open_invoice(
        uow, app[CONFIG], user_id, TRIES, count, method, app[STARS].bot, origin=screen(body)
    )
    return web.json_response({"url": invoice.pay_url, "method": method})


async def post_topup(request: web.Request) -> web.Response:
    """The link to pay for a pack of game stars with the chosen method (Telegram Stars when
    the page names none); they arrive when the payment is settled."""
    await _open(request)
    body, uow, user_id = await body_of(request), request[UOW], request[USER_ID]
    stars, method = _int(body.get("stars")), body.get("method", "stars")
    if stars is None or method not in PAY_METHODS:
        raise Notice(t(BAD_REQUEST))
    cooldown("web_buy", user_id)
    app = request.app
    invoice = await open_invoice(
        uow, app[CONFIG], user_id, KEY, stars, method, app[STARS].bot, origin=screen(body)
    )
    return web.json_response({"url": invoice.pay_url})


async def get_history(request: web.Request) -> web.Response:
    """A page of the player's history (services/games/history.py); `before` is the `next` of
    the page before, as it came."""
    await _open(request)
    before = parse_cursor(request.query.get("before"), BAD_REQUEST)
    page: dict[str, Any] = await history_json(request[UOW], request[USER_ID], before)
    return web.json_response(page)


def add_routes(app: web.Application) -> None:
    app.router.add_post("/api/play/choose", post_choose)
    app.router.add_post("/api/play/chest", post_chest)
    app.router.add_post("/api/play/sale", post_sale)
    app.router.add_post("/api/room/spin", post_spin)
    app.router.add_post("/api/tries/buy", post_buy_tries)
    app.router.add_post("/api/wallet/topup", post_topup)
    app.router.add_get("/api/wallet/history", get_history)
