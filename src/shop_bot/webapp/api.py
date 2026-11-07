"""The JSON API of the games Mini App. Errors become answers in middleware.api_guard."""

import asyncio
import logging
import re
from typing import Any

from aiogram.exceptions import TelegramAPIError
from aiohttp import web

from shop_bot.handlers.ui import put_screen
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games.daily import local_now
from shop_bot.services.games.deliver import send_prize
from shop_bot.services.games.play import NoTries, play
from shop_bot.services.games.tries import KEY
from shop_bot.services.games.view import last_play_json, play_json, state
from shop_bot.services.i18n import current, mark, t
from shop_bot.services.pay_screen import payment_screen
from shop_bot.services.throttle import cooldown
from shop_bot.webapp.keys import (
    BOT,
    CONFIG,
    IS_ADMIN,
    MAKER,
    REVEALS,
    STARS_BOT,
    TASKS,
    UOW,
    USER_ID,
)
from shop_bot.webapp.ui_texts import ui_texts

logger = logging.getLogger(__name__)
REQUEST_ID = re.compile(r"[A-Za-z0-9-]{8,64}")
BAD_REQUEST = mark("Некорректный запрос.")
REVEAL_WAIT = 30.0  # seconds a prize waits for the page to show it, then goes out anyway
NOT_SENT = mark("Не получилось отправить счёт в чат. Откройте бота и нажмите /start.")


async def body_of(request: web.Request) -> dict[str, Any]:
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
    config = request.app[CONFIG]
    body = await state(request[UOW], request[USER_ID], local_now(config))
    admin = request[IS_ADMIN]  # the editor's switch; the endpoints check too
    return web.json_response({**body, "admin": admin, "lang": current(), "ui": ui_texts()})


async def get_last_play(request: web.Request) -> web.Response:
    return web.json_response(await last_play_json(request[UOW], request[USER_ID]))


def _report(task: asyncio.Task[None]) -> None:
    """An unexpected failure of a prize delivery reaches the log instead of vanishing."""
    if not task.cancelled() and task.exception() is not None:
        logger.error("Prize delivery failed", exc_info=task.exception())


def _deliver_later(request: web.Request, user_id: int, order_id: int) -> None:
    """The videos go to the chat once the page has shown the prize (the wheel has stopped), not
    while it still spins; a page that never says so (closed, offline) gets them after REVEAL_WAIT."""
    app = request.app
    key = (user_id, order_id)
    shown = app[REVEALS][key] = asyncio.Event()

    async def deliver() -> None:
        waiting = asyncio.ensure_future(shown.wait())
        await asyncio.wait({waiting}, timeout=REVEAL_WAIT)  # shown, or not worth waiting more
        waiting.cancel()
        app[REVEALS].pop(key, None)
        await send_prize(app[BOT], app[MAKER], order_id)

    task = asyncio.create_task(deliver())
    app[TASKS].add(task)
    task.add_done_callback(app[TASKS].discard)
    task.add_done_callback(_report)


async def _is_replay(uow: Uow, user_id: int, request_id: str) -> bool:
    known = await uow.games.play_by_request(request_id)
    return known is not None and known.user_id == user_id


async def post_play(request: web.Request) -> web.Response:
    body, uow, user_id = await body_of(request), request[UOW], request[USER_ID]
    game_id, tier_id = _int(body.get("game_id")), _int(body.get("tier_id"), nullable=True)
    request_id = body.get("request_id")
    if game_id is None or not isinstance(request_id, str) or not REQUEST_ID.fullmatch(request_id):
        raise Notice(t(BAD_REQUEST))
    if not await _is_replay(uow, user_id, request_id):  # a replay is answered, never throttled
        cooldown("web_play", user_id)
    now = local_now(request.app[CONFIG])
    try:
        result = await play(uow, user_id, game_id, tier_id, request_id, now)
    except NoTries as notice:  # the page offers to buy tries
        return web.json_response({"error": "no_tries", "message": str(notice)}, status=400)
    if not result.replayed and result.order_id is not None:
        _deliver_later(request, user_id, result.order_id)
    return web.json_response(await play_json(uow, result))


async def post_shown(request: web.Request) -> web.Response:
    """The page has shown the prize of `order_id`: its videos may go to the chat now."""
    order_id = _int((await body_of(request)).get("order_id"))
    shown = request.app[REVEALS].get((request[USER_ID], order_id or 0))
    if shown is not None:
        shown.set()
    return web.json_response({"ok": True})


async def post_buy_tries(request: web.Request) -> web.Response:
    """The Mini App cannot show the bot's payment screen, so the bot puts it in the player's chat
    (in place of the chat's current screen) and the page tells the player to pay there; the tries
    arrive when the invoice is paid, and the page shows them when it is opened again."""
    body, uow, user_id = await body_of(request), request[UOW], request[USER_ID]
    count = _int(body.get("count"))
    if count is None:
        raise Notice(t(BAD_REQUEST))
    cooldown("web_buy", user_id)
    app = request.app
    screen = await payment_screen(uow, app[CONFIG], app.get(STARS_BOT), user_id, KEY, count)
    try:
        await put_screen(app[BOT], user_id, screen)
    except TelegramAPIError as error:
        logger.warning("The payment screen did not reach %s: %s", user_id, error)
        raise Notice(t(NOT_SENT)) from error
    return web.json_response({"sent": True})


async def post_reminder(request: web.Request) -> web.Response:
    """The player's switch of the «Бесплатная попытка снова доступна» reminder."""
    body, uow, user_id = await body_of(request), request[UOW], request[USER_ID]
    wanted = body.get("on")
    user = await uow.users.get(user_id)
    if not isinstance(wanted, bool) or user is None:
        raise Notice(t(BAD_REQUEST))
    user.luck_reminder = wanted
    return web.json_response({"on": wanted})


def add_routes(app: web.Application) -> None:
    app.router.add_get("/api/state", get_state)
    app.router.add_get("/api/plays/last", get_last_play)
    app.router.add_post("/api/play", post_play)
    app.router.add_post("/api/play/shown", post_shown)
    app.router.add_post("/api/tries/buy", post_buy_tries)
    app.router.add_post("/api/reminder", post_reminder)
