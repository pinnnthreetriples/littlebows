"""The owner's editor of the secret room's star wheel: /api/admin/room.

Only admins get here: api_guard answers 403 to anyone else before a handler runs (every
/api/admin/* path); a save that changes the price, the packs, the withdrawal or the gifts is only the
main admin's (services/main_only.py). The rules and the body are in services/games/room_editor.py.

    GET /api/admin/room  -> room_wheel_json and main_admin (this admin may change those)
    PUT /api/admin/room  {sectors: [{stars, weight}] × 4..12 in order (an `id` may come along
                          and must be the sector's place 1..N), spin_price (the live price of a
                          try, which the main editor sets too) and packs: [...] (each one left
                          out stays as it is: the page sends what was changed on it),
                          withdraw_min (the stars withdrawal's least balance: optional;
                          withdraw.py), top_deposit and free_cap (the stars a player must have
                          bought to win the big sectors, and the biggest sector the others win:
                          both or none; room.py), the four gift_* of gifts.py SETTINGS: all or
                          none}
                         -> the same as GET, as saved; a refusal is {"message"} with 400 and
                            writes nothing"""

from aiohttp import web

from shop_bot.services import admins, main_only
from shop_bot.services.errors import Notice
from shop_bot.services.games import room_editor
from shop_bot.services.games.gifts import SETTINGS as GIFTS
from shop_bot.services.i18n import t
from shop_bot.webapp.api import BAD_REQUEST, body_of
from shop_bot.webapp.keys import CONFIG, UOW, USER_ID

PRICE, PACKS, WITHDRAW = "spin_price", "packs", "withdraw_min"
GATE = ("top_deposit", "free_cap")


async def get_room(request: web.Request) -> web.Response:
    main = admins.is_main(request.app[CONFIG], request[USER_ID])
    body = await room_editor.room_wheel_json(request[UOW])
    return web.json_response(body | {"main_admin": main})


async def put_room(request: web.Request) -> web.Response:
    uow, body = request[UOW], await body_of(request)
    gated, gifted = set(body) & set(GATE), set(body) & set(GIFTS)
    whole = gated in (set(), set(GATE)) and gifted in (set(), set(GIFTS))
    if set(body) - {PRICE, PACKS, WITHDRAW, *GATE, *GIFTS} != {"sectors"} or not whole:
        raise Notice(t(BAD_REQUEST))
    sectors = room_editor.check_sectors(body["sectors"])
    price = room_editor.check_price(body[PRICE]) if PRICE in body else None
    packs = room_editor.check_packs(body[PACKS]) if PACKS in body else None
    least = room_editor.check_withdraw(body[WITHDRAW]) if WITHDRAW in body else None
    gate = room_editor.check_gate(*(body[key] for key in GATE)) if gated else None
    gifts = room_editor.check_gifts([body[key] for key in GIFTS]) if gifted else None
    if await room_editor.new_prices(uow, price, packs):
        main_only.require(request.app[CONFIG], request[USER_ID], main_only.PRICES)
    if await room_editor.new_terms(uow, least, gifts):
        main_only.require(request.app[CONFIG], request[USER_ID], main_only.TERMS)
    await room_editor.save_room_wheel(uow, sectors, price, packs, least, gate, gifts)
    return await get_room(request)


def add_routes(app: web.Application) -> None:
    app.router.add_get("/api/admin/room", get_room)
    app.router.add_put("/api/admin/room", put_room)
