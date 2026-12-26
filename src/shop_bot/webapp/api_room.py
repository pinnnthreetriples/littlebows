"""The JSON API of the secret room and the star wallet (the games' deck of won videos, the newbie's
chests, the chests of a «Скидка» sector, keys, the star wheel, topping up, the history). The
contract is in services/games/deck.py, chests.py, sale.py, room.py, wallet.py and history.py."""

import asyncio
import logging
from collections.abc import Coroutine
from typing import Any

from aiohttp import web

from shop_bot.services.errors import Notice
from shop_bot.services.games import chest_rest, chests, new_game, sale
from shop_bot.services.games.deck import choose, deliver
from shop_bot.services.games.deliver import send_prize
from shop_bot.services.games.history import history_json, parse_cursor
from shop_bot.services.games.room import spin
from shop_bot.services.games.spend import NoTries
from shop_bot.services.games.video_price import PriceMoved
from shop_bot.services.i18n import t
from shop_bot.services.lifetime import utc_now
from shop_bot.services.throttle import cooldown
from shop_bot.webapp.api import BAD_REQUEST, REQUEST_ID, _int, _offer, body_of
from shop_bot.webapp.keys import BOT, CONFIG, IS_ADMIN, MAKER, TASKS, UOW, USER_ID
from shop_bot.webapp.refusals import ROOM, answer_refused

logger = logging.getLogger(__name__)


async def _open(request: web.Request) -> None:
    """While the owner's switch is off a player gets 404 here (services/games/new_game.py)."""
    if not await new_game.is_open(request[UOW], request[IS_ADMIN]):
        raise web.HTTPNotFound()


def _report(task: asyncio.Task[None]) -> None:
    if not task.cancelled() and task.exception() is not None:
        logger.error("Delivery of a chosen deck failed", exc_info=task.exception())


async def post_choose(request: web.Request) -> web.Response:
    """The player's choice for a deck: the cards to sell and, in «Барабаны», those that
    `burn`ed with no choice (the rest are kept)."""
    await _open(request)
    body, uow, user_id = await body_of(request), request[UOW], request[USER_ID]
    play_id, sell = _int(body.get("play_id")), body.get("sell")
    burn = body.get("burn", [])
    if play_id is None or not isinstance(sell, list) or not isinstance(burn, list):
        raise Notice(t(BAD_REQUEST))
    sold, burned = (
        [c for card in cards if (c := _int(card)) is not None] for cards in (sell, burn)
    )
    answer, fresh = await choose(uow, user_id, play_id, sold, utc_now(), burned)
    if fresh:  # the kept videos go to the chat, away from the answer
        app = request.app
        task = asyncio.create_task(deliver(app[BOT], app[MAKER], app[CONFIG].tz, user_id, play_id))
        app[TASKS].add(task)
        task.add_done_callback(app[TASKS].discard)
        task.add_done_callback(_report)
    return web.json_response(answer)


async def post_chest(request: web.Request) -> web.Response:
    """The choice of the chests of a won video: `action` «one» (with `chest` 0..2), «some» (with
    `chests`: one to three of them), «all» or «sell»; then, while others are left, «some» of them,
    «rest» (all of them) or «skip» (chest_rest.py). `price`: the tries the action costs on the page."""
    await _open(request)
    body, uow, user_id = await body_of(request), request[UOW], request[USER_ID]
    play_id, action = _int(body.get("play_id")), body.get("action")
    picked = _picked(body, action)
    if play_id is None or action not in chests.ACTIONS + chest_rest.ACTIONS:
        raise Notice(t(BAD_REQUEST))
    shown = _int(body.get("price"), nullable=True)
    try:
        if action in chest_rest.ACTIONS:
            return web.json_response(await _rest(request, play_id, action, picked, shown))
        answer, fresh = await chests.choose(uow, user_id, play_id, action, picked, shown, utc_now())
        if action == chest_rest.SOME and not fresh and answer["rest"] == chest_rest.HELD:
            answer = await _rest(request, play_id, action, picked, shown)
    except (NoTries, PriceMoved) as notice:
        return _unpaid(notice)
    if fresh:  # the kept videos go to the chat, then the newbie's offer
        _later(
            request,
            deliver(request.app[BOT], request.app[MAKER], request.app[CONFIG].tz, user_id, play_id),
        )
    # the scenario ended at the play: the offer as the play's own answer gives it (the lobby's badge)
    return web.json_response(answer | {"offer": await _offer(request, play_id)})


def _unpaid(notice: NoTries | PriceMoved) -> web.Response:
    """A video the player did not get for his tries: too few (the page opens the shop of tries and
    asks again), or the page shows another price."""
    if isinstance(notice, NoTries):
        return web.json_response({"error": "no_tries", "message": str(notice)}, status=400)
    return web.json_response({"error": "price_changed", "message": str(notice)}, status=409)


def _picked(body: dict[str, Any], action: Any) -> list[int]:
    """The chests the page names: `chests` of «some», else the one `chest`, if any."""
    if action != chest_rest.SOME:
        one = _int(body.get("chest"), nullable=True)
        return [] if one is None else [one]
    named = body.get("chests")
    if not isinstance(named, list):
        raise Notice(t(BAD_REQUEST))
    return [n for each in named if (n := _int(each)) is not None]


async def _rest(
    request: web.Request, play_id: int, action: str, picked: list[int], shown: int | None
) -> dict[str, Any]:
    answer, sent = await chest_rest.choose(
        request[UOW], request[USER_ID], play_id, action, picked, shown, utc_now()
    )
    if sent is not None:  # the bought videos go to the chat
        _later(request, send_prize(request.app[BOT], request.app[MAKER], sent))
    return answer


async def post_sale(request: web.Request) -> web.Response:
    """The chests of a «Скидка» sector (sale.py): `action` «one» (with `chest` 0..2), «some» (with
    `chests`: one to three of them), «all», then «rest» after either of the first two, or «skip»
    (the player closed them). `price`: the tries of one video the page shows. Too few tries: error
    "no_tries", the page opens the shop and asks again."""
    await _open(request)
    body, uow, user_id = await body_of(request), request[UOW], request[USER_ID]
    play_id, action = _int(body.get("play_id")), body.get("action")
    picked = _picked(body, action)
    if play_id is None or action not in sale.ACTIONS:
        raise Notice(t(BAD_REQUEST))
    try:
        shown = _int(body.get("price"), nullable=True)
        answer, sent = await sale.choose(uow, user_id, play_id, action, picked, shown, utc_now())
    except (NoTries, PriceMoved) as notice:
        return _unpaid(notice)
    if sent is not None:  # the bought videos go to the chat
        _later(request, send_prize(request.app[BOT], request.app[MAKER], sent))
    return web.json_response(answer)


def _later(request: web.Request, job: Coroutine[Any, Any, None]) -> None:
    app = request.app
    task = asyncio.create_task(job)
    app[TASKS].add(task)
    task.add_done_callback(app[TASKS].discard)
    task.add_done_callback(_report)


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
    except Exception as error:
        return await answer_refused(request, error, ROOM, "room")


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
    app.router.add_get("/api/wallet/history", get_history)
