"""The JSON API of the games Mini App. Errors become answers in middleware.api_guard."""

import asyncio
import logging
import re
from datetime import datetime
from typing import Any

from aiohttp import web

from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games.deliver import send_prize
from shop_bot.services.games.play import play
from shop_bot.services.games.view import last_play_json, play_json, state
from shop_bot.services.i18n import mark, t
from shop_bot.services.throttle import cooldown
from shop_bot.services.topup import new_topup
from shop_bot.webapp.keys import BOT, CONFIG, MAKER, STARS_BOT, TASKS, UOW, USER_ID

logger = logging.getLogger(__name__)
REQUEST_ID = re.compile(r"[A-Za-z0-9-]{8,64}")
METHODS = ("stars", "cryptobot")
BAD_REQUEST = mark("Некорректный запрос.")


async def _body(request: web.Request) -> dict[str, Any]:
    try:
        body = await request.json()
    except ValueError:
        body = None
    if not isinstance(body, dict):
        raise Notice(t(BAD_REQUEST))
    return body


def _int(value: object, *, nullable: bool = False) -> int | None:
    if value is None and nullable:
        return None
    if isinstance(value, int) and not isinstance(value, bool):
        return value
    raise Notice(t(BAD_REQUEST))


async def get_state(request: web.Request) -> web.Response:
    return web.json_response(await state(request[UOW], request[USER_ID]))


async def get_last_play(request: web.Request) -> web.Response:
    return web.json_response(await last_play_json(request[UOW], request[USER_ID]))


def _report(task: asyncio.Task[None]) -> None:
    """An unexpected failure of a prize delivery reaches the log instead of vanishing."""
    if not task.cancelled() and task.exception() is not None:
        logger.error("Prize delivery failed", exc_info=task.exception())


def _deliver_later(request: web.Request, order_id: int) -> None:
    app = request.app
    task = asyncio.create_task(send_prize(app[BOT], app[MAKER], app[CONFIG], order_id))
    app[TASKS].add(task)
    task.add_done_callback(app[TASKS].discard)
    task.add_done_callback(_report)


async def _is_replay(uow: Uow, user_id: int, request_id: str) -> bool:
    known = await uow.games.play_by_request(request_id)
    return known is not None and known.user_id == user_id


async def post_play(request: web.Request) -> web.Response:
    body, uow, user_id = await _body(request), request[UOW], request[USER_ID]
    game_id, tier_id = _int(body.get("game_id")), _int(body.get("tier_id"), nullable=True)
    request_id = body.get("request_id")
    if game_id is None or not isinstance(request_id, str) or not REQUEST_ID.fullmatch(request_id):
        raise Notice(t(BAD_REQUEST))
    if not await _is_replay(uow, user_id, request_id):  # a replay is answered, never throttled
        cooldown("web_play", user_id)
    now = datetime.now(request.app[CONFIG].tz).replace(tzinfo=None)
    result = await play(uow, user_id, game_id, tier_id, request_id, now)
    if not result.replayed and result.order_id is not None:
        _deliver_later(request, result.order_id)
    return web.json_response(await play_json(uow, result))


async def post_topup(request: web.Request) -> web.Response:
    body, uow, user_id = await _body(request), request[UOW], request[USER_ID]
    method, amount = body.get("method"), _int(body.get("amount_cents"))
    if method not in METHODS or amount is None:
        raise Notice(t(BAD_REQUEST))
    cooldown("web_topup", user_id)
    app = request.app
    topup = await new_topup(uow, app[CONFIG], user_id, amount, method, app.get(STARS_BOT))
    return web.json_response({"pay_url": topup.pay_url})


def add_routes(app: web.Application) -> None:
    app.router.add_get("/api/state", get_state)
    app.router.add_get("/api/plays/last", get_last_play)
    app.router.add_post("/api/play", post_play)
    app.router.add_post("/api/topup", post_topup)
