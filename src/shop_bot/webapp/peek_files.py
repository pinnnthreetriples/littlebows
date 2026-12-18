"""The blurred pieces of the videos (services/games/peek.py) for the game page.

A piece's name is a random word the page learns only with a card or a chest it was dealt, so the
address cannot be guessed. A piece taken away by the owner, or any piece while the switch is off,
is not found."""

import re

from aiohttp import web

from shop_bot.repos.uow import Uow
from shop_bot.services.games.peek import PATH, on
from shop_bot.webapp.keys import CONFIG, MAKER
from shop_bot.webapp.static_files import file_response

NAME = re.compile(r"[A-Za-z0-9_-]{22}")  # secrets.token_urlsafe(16)


async def piece(request: web.Request) -> web.FileResponse:
    token = request.match_info["token"]
    if not NAME.fullmatch(token):
        raise web.HTTPNotFound
    async with request.app[MAKER]() as session:
        uow = Uow(session)
        shown = await on(uow) and await uow.peeks.shown(token)
    path = request.app[CONFIG].peeks_dir / f"{token}.webp"
    if not shown or not path.is_file():
        raise web.HTTPNotFound
    return file_response(path)  # with its WebP type (static_files.add_headers: how long kept)


def add_routes(app: web.Application) -> None:
    app.router.add_get(f"{PATH}{{token}}.webp", piece)
