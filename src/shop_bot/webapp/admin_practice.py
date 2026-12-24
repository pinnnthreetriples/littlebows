"""The owner's practice («👑 Режим владельца», owner 2026-12-18): /api/admin/practice.

In practice the page spins its wheels on its own, as its demo does, with the real wheels and the
prize he picks: no play, no spin, no chest reaches the server, so nothing is spent, given or
counted. The page only asks here for what makes the practice look as a player sees it: real
blurred pieces (services/games/peek.py; none while the owner's switch is off), the price of
«Открыть все» and the shop's price of one video in Stars (the discount window strikes it out and
shows it less the discount won; 0 when the shop has no Stars price: no price row then, as for a
player). This handler only reads. Only admins get here: api_guard answers 403 to anyone
else before it runs."""

from aiohttp import web

from shop_bot.services.games import chests, peek
from shop_bot.services.games.prize import prize_value_stars
from shop_bot.webapp.keys import UOW

# the three chests' pieces: a deck of two and more videos shows none (owner 2026-12-19), so the
# practice never needs more than the chests do
PIECES = 3


async def get_practice(request: web.Request) -> web.Response:
    uow = request[UOW]
    pieces = await uow.peeks.some_ready_pieces(PIECES) if await peek.on(uow) else []
    return web.json_response(
        {
            "peeks": [peek.address(*p) for p in pieces],
            "chest_price": await chests.price(uow),
            "video_stars": await prize_value_stars(uow, 1),
        }
    )


def add_routes(app: web.Application) -> None:
    app.router.add_get("/api/admin/practice", get_practice)
