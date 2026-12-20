"""The code of the game's owner editor, served only to admins.

It describes the settings players must not see (the hidden limits, the newbies' scenarios), so the
build keeps it apart from the public files (next/owner/, prototypes/minigames-next/tools/owner-chunk.ts).
A module import cannot carry an Authorization header, so an admin first asks /api/admin/module
(api_guard checks the admin) for a short-lived signed key and imports /next/owner/<file>?k=<key>.
The key names its admin, who is checked again when the file is fetched; an expired, forged or no
longer admin key answers 404.

The file sits beside the page's assets/, so its relative imports (../assets/…) are the very modules
the page runs. A page of a build before /next/ was the page asks /next/v/<version>/owner/<file>: the
same file (it is named by its content) or, when it changed, a 404, and the page reloads itself."""

import re

from aiohttp import web

from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from shop_bot.webapp import signed
from shop_bot.webapp.keys import CONFIG, MAKER, USER_ID
from shop_bot.webapp.next_game import NEXT
from shop_bot.webapp.static_files import file_response

FILES = NEXT / "owner"
NAME = re.compile(r"[\w-]+\.js")
TTL = 600  # seconds the key stays valid: enough to import the editor once
PURPOSE = b"owner-js:"


def sign(token: str, user_id: int, now: float | None = None) -> str:
    return signed.sign(PURPOSE, token, user_id, TTL, now)


async def module_key(request: web.Request) -> web.Response:
    """/api/admin/module: the key this admin imports the editor with."""
    token = request.app[CONFIG].bot_token.get_secret_value()
    return web.json_response({"key": sign(token, request[USER_ID])})


async def owner_file(request: web.Request) -> web.StreamResponse:
    name, app = request.match_info["name"], request.app
    token = app[CONFIG].bot_token.get_secret_value()
    user_id = signed.verify(PURPOSE, token, request.query.get("k", ""))
    if user_id is None or not NAME.fullmatch(name) or not (FILES / name).is_file():
        raise web.HTTPNotFound
    async with app[MAKER]() as session:
        if not await admins.is_admin(Uow(session), app[CONFIG], user_id):
            raise web.HTTPNotFound
    return file_response(FILES / name)


def add_routes(app: web.Application) -> None:
    app.router.add_get("/api/admin/module", module_key)
    app.router.add_get("/next/owner/{name}", owner_file)
    app.router.add_get("/next/v/{version:[0-9a-f]+}/owner/{name}", owner_file)
