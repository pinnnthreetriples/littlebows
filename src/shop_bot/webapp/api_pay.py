"""What the games Mini App sells: tries (services/games/tries.py) and game stars (services/games/wallet.py).
Both answer with the link of an invoice of the common payment flow (services/checkout.py) and its `id`: the
state's `settled` holds it once it is paid and given."""

from typing import Any

from aiohttp import web

from shop_bot.repos.uow import Uow
from shop_bot.services.checkout import open_free, open_invoice
from shop_bot.services.errors import Notice
from shop_bot.services.fulfil import complete
from shop_bot.services.games import tries, tries_for_stars, wallet
from shop_bot.services.games.spend import PRICE_CHANGED
from shop_bot.services.i18n import t
from shop_bot.services.payables import price_of
from shop_bot.services.places import game_place
from shop_bot.services.throttle import cooldown
from shop_bot.webapp.api import BAD_REQUEST, PAY_METHODS, REQUEST_ID, _int, body_of
from shop_bot.webapp.api_room import _open
from shop_bot.webapp.keys import BOT, CONFIG, STARS, UOW, USER_ID
from shop_bot.webapp.refusals import ACCOUNT, refusal


def _paid(body: dict[str, Any]) -> frozenset[int]:
    """The invoices the page saw paid (`paid`, a list of ids): bought again before the payment is
    credited, the same thing gets an invoice of its own, not the paid one once more."""
    ids = body.get("paid")
    return frozenset(i for i in ids if type(i) is int) if isinstance(ids, list) else frozenset()


async def _buy_from_account(
    uow: Uow, user_id: int, count: int, shown: int | None, request_id: object
) -> web.Response:
    if not isinstance(request_id, str) or not REQUEST_ID.fullmatch(request_id):
        raise Notice(t(BAD_REQUEST))
    try:
        await tries_for_stars.buy(uow, user_id, count, shown, request_id)
    except tuple(ACCOUNT) as notice:
        return refusal(notice, ACCOUNT)
    return web.json_response({"url": "", "method": tries_for_stars.METHOD})


async def post_buy_tries(request: web.Request) -> web.Response:
    """The link to pay for a pack of tries with the chosen method; the page opens it inside
    Telegram, and the tries arrive when the payment is settled. `place`: the screen it was asked for
    from (services/places.py). None are sold while the game they are spent in is closed. A 100% promo code gives them at once: the link is empty. `price`: the stars
    the page shows for the pack; it costs more now: error "price_changed", no invoice. The method
    «wallet» pays from the player's account of stars and gives them at once, with no link too; the page
    names it by `request_id`, and a repeat takes nothing more."""
    await _open(request)
    body, uow, user_id = await body_of(request), request[UOW], request[USER_ID]
    count, method = _int(body.get("count")), body.get("method")
    shown = _int(body.get("price"), nullable=True)
    if count is None or not isinstance(method, str):
        raise Notice(t(BAD_REQUEST))
    if method == tries_for_stars.METHOD:
        return await _buy_from_account(uow, user_id, count, shown, body.get("request_id"))
    app = request.app
    price = await price_of(uow, user_id, await tries.quote(uow, count))
    if shown is not None and price.stars > shown:
        return web.json_response(
            {"error": "price_changed", "message": t(PRICE_CHANGED)}, status=409
        )
    cooldown(
        "web_buy", user_id
    )  # after the price: the next press, at the new one, is not «too often»
    if price.free:
        invoice = await open_free(uow, user_id, tries.KEY, count)
        await complete(uow, app[BOT], app[CONFIG], invoice.id)
        return web.json_response({"url": "", "method": method})
    invoice = await open_invoice(
        *(uow, app[CONFIG], user_id, tries.KEY, count, method, app[STARS].bot, _paid(body)),
        place=game_place(body.get("place")),
    )
    return web.json_response({"url": invoice.pay_url, "method": method, "id": invoice.id})


async def post_topup(request: web.Request) -> web.Response:
    """The link to pay for a pack of game stars with the chosen method (Telegram Stars when
    the page names none); they arrive when the payment is settled."""
    await _open(request)
    body, uow, user_id = await body_of(request), request[UOW], request[USER_ID]
    stars, method = _int(body.get("stars")), body.get("method", "stars")
    if stars is None or method not in PAY_METHODS:
        raise Notice(t(BAD_REQUEST))
    cooldown("web_topup", user_id)
    app = request.app
    invoice = await open_invoice(
        *(uow, app[CONFIG], user_id, wallet.KEY, stars, method, app[STARS].bot, _paid(body)),
        place=game_place(body.get("place")),
    )
    return web.json_response({"url": invoice.pay_url, "id": invoice.id})


def add_routes(app: web.Application) -> None:
    app.router.add_post("/api/tries/buy", post_buy_tries)
    app.router.add_post("/api/wallet/topup", post_topup)
