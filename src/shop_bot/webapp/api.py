"""The JSON API of the games Mini App. Errors become answers in middleware.api_guard."""

import asyncio
import logging
import re
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Any

from aiogram.exceptions import TelegramAPIError
from aiohttp import web

from shop_bot import analytics
from shop_bot.repos.uow import Uow
from shop_bot.services.checkout import method_is_on, open_invoice
from shop_bot.services.errors import Notice
from shop_bot.services.game_discount_offer import offer_json, send_discount
from shop_bot.services.games import new_game
from shop_bot.services.games.daily import local_now
from shop_bot.services.games.deliver import send_prize
from shop_bot.services.games.play import NoStars, NoTries, PlayResult, play
from shop_bot.services.games.reveal import REVEAL_WAIT, release
from shop_bot.services.games.spend import PriceChanged
from shop_bot.services.games.streak import coupon_of
from shop_bot.services.games.tries import KEY
from shop_bot.services.games.view import last_play_json, play_json, state
from shop_bot.services.i18n import current, mark, t
from shop_bot.services.lifetime import utc_now
from shop_bot.services.newbie_offer import made_by, send_offer
from shop_bot.services.personal_discount import SCOPE
from shop_bot.services.throttle import cooldown
from shop_bot.webapp.keys import (
    BOT,
    CONFIG,
    IS_ADMIN,
    MAKER,
    ON_SITE,
    REVEALS,
    STARS,
    TASKS,
    UOW,
    USER_ID,
)
from shop_bot.webapp.site_gate import telegram_only

logger = logging.getLogger(__name__)
REQUEST_ID = re.compile(r"[A-Za-z0-9-]{8,64}")
PAY_METHODS = ("stars", "cryptobot")  # in the order the page offers them
BAD_REQUEST = mark("Некорректный запрос.")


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
    config, uow = request.app[CONFIG], request[UOW]
    await uow.visits.mark(request[USER_ID], "games")
    body = await state(uow, request[USER_ID], local_now(config), request[IS_ADMIN])
    stars_bot = request.app[STARS].bot
    body["tries"]["methods"] = [
        m for m in PAY_METHODS if await method_is_on(uow, config, m, stars_bot)
    ]
    body["offer"] = await _offer(request)
    admin = request[IS_ADMIN]  # the editor's switch; the endpoints check too
    payload: dict[str, Any] = {**body, "admin": admin, "lang": current()}
    # the game's error reports are taken (webapp/tunnel.py): the page then starts Sentry once its home rests
    payload["reports"] = bool(config.sentry_game_dsn.strip())
    # the game sends its analytics events (webapp/events.py) only when the server takes them
    payload["events"] = analytics.on()
    tg_only = await telegram_only(request)
    if tg_only is not None:
        payload["telegram_only"] = tg_only
    return web.json_response(payload)


async def _offer(
    request: web.Request, play_id: int | None = None, discount: int = 0
) -> dict[str, Any] | None:
    """The player's own discount while it lasts: the newbie's offer or a discount won in a game
    (services/game_discount_offer.py). With `play_id`, only if that play made it: it ended the
    newbie's scenario or brought a `discount`. The new game also gets its `scope`: regular videos."""
    uow, user_id = request[UOW], request[USER_ID]
    if play_id is not None and not discount and not await made_by(uow, play_id, user_id):
        return None
    name = ""  # the page then offers no link
    try:
        name = (await request.app[BOT].me()).username or ""
    except (TelegramAPIError, OSError):
        pass
    offer = await offer_json(uow, user_id, utc_now(), name)
    if offer is not None and await new_game.is_open(uow, request[IS_ADMIN]):
        offer["scope"] = SCOPE
    return offer


async def get_last_play(request: web.Request) -> web.Response:
    now = datetime.now(UTC).replace(tzinfo=None)  # created_at is stored in UTC
    new = await new_game.is_open(request[UOW], request[IS_ADMIN])
    body = await last_play_json(request[UOW], request[USER_ID], now, new)
    if body is not None:
        gift = body.get("streak_gift") or {}  # the daily streak's may be a coupon too
        coupon = body["discount"] if body["coupon"] else gift.get("left", 0)
        body["offer"] = await _offer(request, body["play_id"], coupon)
    return web.json_response(body)


def _report(task: asyncio.Task[None]) -> None:
    """An unexpected failure of a prize delivery reaches the log instead of vanishing."""
    if not task.cancelled() and task.exception() is not None:
        logger.error("Prize delivery failed", exc_info=task.exception())


def _after_reveal(
    request: web.Request, key: tuple[int, int], send: Callable[[bool], Awaitable[None]]
) -> None:
    """Runs `send` once the page has shown the prize (the wheel has stopped), not while it still
    spins; a page that never says so (closed, offline) gets it after REVEAL_WAIT. `send` is told
    whether the page said so."""
    app = request.app
    shown = app[REVEALS][key] = asyncio.Event()

    async def later() -> None:
        waiting = asyncio.ensure_future(shown.wait())
        done, _ = await asyncio.wait({waiting}, timeout=REVEAL_WAIT)
        waiting.cancel()
        app[REVEALS].pop(key, None)
        await send(bool(done))

    task = asyncio.create_task(later())
    app[TASKS].add(task)
    task.add_done_callback(app[TASKS].discard)
    task.add_done_callback(_report)


def _deliver_later(request: web.Request, user_id: int, order_id: int, offer: bool) -> None:
    """The videos go to the chat once the prize is shown; the newbie's `offer` follows them
    (services/newbie_offer.py)."""
    app = request.app

    async def deliver(seen: bool) -> None:
        if not seen:
            async with app[MAKER]() as session:
                await release(Uow(session), user_id, order_id)
        await send_prize(app[BOT], app[MAKER], order_id)
        if offer:
            await send_offer(app[BOT], app[MAKER], user_id, app[CONFIG].tz)

    _after_reveal(request, (user_id, order_id), deliver)


def _announce_later(request: web.Request, user_id: int, play_id: int) -> None:
    """A won discount's screen goes to the chat once the prize is shown. It has no order, so its
    reveal is keyed by minus the play's id (order ids are positive)."""
    app = request.app

    async def announce(_seen: bool) -> None:
        await send_discount(app[BOT], app[MAKER], user_id, play_id, app[CONFIG].tz)

    _after_reveal(request, (user_id, -play_id), announce)


async def _is_replay(uow: Uow, user_id: int, request_id: str) -> bool:
    known = await uow.games.play_by_request(request_id)
    return known is not None and known.user_id == user_id


async def _prize_event(uow: Uow, user_id: int, game_id: int, result: PlayResult) -> None:
    """What the draw gave, for the economy (the play is committed already): the game, the kind of
    prize, how much, whether it was the day's free try, and whether its videos wait for the
    player's choice (`deck_choice`, `chests_choice`). An admin's play counts too, as his stars do
    (`stars_move`): the economy's sums must agree. Its star cost is `stars_move` «spin»."""
    game = await uow.games.game(game_id)
    kind = "video" if result.videos else "discount" if result.discount else "empty"
    kind = "coupon" if kind == "discount" and result.coupon else kind
    kind = "ticket" if kind == "empty" and result.tries else kind
    props: dict[str, analytics.Value] = {"game": game.kind if game else "unknown", "prize": kind}
    props |= {"videos": result.videos, "tries": result.tries, "discount": result.discount}
    analytics.capture(user_id, "prize_won", props | {"free": result.free, "held": result.held})


async def _after_play(request: web.Request, game_id: int, result: PlayResult) -> None:
    """What a new play (not a replay) starts once it is committed; its analytics event last, so
    nothing it reads can keep the prize from the chat."""
    uow, user_id = request[UOW], request[USER_ID]
    if request[ON_SITE]:
        await uow.site.mark_played(result.play_id)
    if result.order_id is not None and not result.held:
        _deliver_later(request, user_id, result.order_id, result.offer)
    if result.discount and result.coupon:
        _announce_later(request, user_id, result.play_id)
    await _prize_event(uow, user_id, game_id, result)


async def post_play(request: web.Request) -> web.Response:
    body, uow, user_id = await body_of(request), request[UOW], request[USER_ID]
    game_id, tier_id = _int(body.get("game_id")), _int(body.get("tier_id"), nullable=True)
    request_id = body.get("request_id")
    deck, pay = body.get("deck", False), body.get("pay")
    price = _int(body.get("price"), nullable=True)  # the stars the page showed; older pages: none
    if game_id is None or not isinstance(request_id, str) or not REQUEST_ID.fullmatch(request_id):
        raise Notice(t(BAD_REQUEST))
    if not isinstance(deck, bool) or pay not in (None, "stars"):
        raise Notice(t(BAD_REQUEST))
    new = await new_game.is_open(uow, request[IS_ADMIN])
    if (deck or pay) and not new:
        raise web.HTTPNotFound()  # the new game's plays wait for the owner's switch
    if not await _is_replay(uow, user_id, request_id):  # a replay is answered, never throttled
        cooldown("web_play", user_id)
    now = local_now(request.app[CONFIG])
    try:
        result = await play(
            uow,
            user_id,
            game_id,
            request_id,
            now,
            tz=request.app[CONFIG].tz,
            tier_id=tier_id,
            deck=deck,
            pay=pay,
            admin=request[IS_ADMIN],
            price=price,
        )
    except PriceChanged as notice:  # the page reads the price again
        return web.json_response({"error": "price_changed", "message": str(notice)}, status=409)
    except NoTries as notice:  # the page offers to buy tries
        return web.json_response({"error": "no_tries", "message": str(notice)}, status=400)
    except NoStars as notice:  # the page offers to top up the stars
        return web.json_response({"error": "no_stars", "message": str(notice)}, status=400)
    if not result.replayed:
        await _after_play(request, game_id, result)
    body = await play_json(uow, result, new_game=new)
    # a discount's chests offer no coupon; the daily streak's gift may be one
    coupon = (result.discount if body["coupon"] else 0) or coupon_of(result.gift)
    won = result.videos or coupon
    body["offer"] = await _offer(request, result.play_id, coupon) if won else None
    return web.json_response(body)


async def post_shown(request: web.Request) -> web.Response:
    """The page has shown the prize: the videos of `order_id` may go to the chat now, and so may
    the screen of the discount the play `play_id` won."""
    body = await body_of(request)
    order_id = _int(body.get("order_id"), nullable=True)
    play_id = _int(body.get("play_id"), nullable=True)
    if order_id is not None:
        await release(request[UOW], request[USER_ID], order_id)
    for key in (order_id or 0, -(play_id or 0)):
        shown = request.app[REVEALS].get((request[USER_ID], key))
        if shown is not None:
            shown.set()
    return web.json_response({"ok": True})


async def post_buy_tries(request: web.Request) -> web.Response:
    """The link to pay for a pack of tries with the chosen method; the page opens it inside
    Telegram, and the tries arrive when the payment is settled."""
    body, uow, user_id = await body_of(request), request[UOW], request[USER_ID]
    count, method = _int(body.get("count")), body.get("method")
    if count is None or not isinstance(method, str):
        raise Notice(t(BAD_REQUEST))
    cooldown("web_buy", user_id)
    app = request.app
    invoice = await open_invoice(uow, app[CONFIG], user_id, KEY, count, method, app[STARS].bot)
    return web.json_response({"url": invoice.pay_url, "method": method})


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
