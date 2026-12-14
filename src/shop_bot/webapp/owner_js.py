"""The owner's editor code, served only to admins.

editor.js, sheet.js, scenarios.js, samples-edit.js and room-editor.js describe the game settings players must not see, so they are not public
files (static_files.PRIVATE). A module import cannot carry the initData header, so an admin first
asks /api/admin/module (api_guard checks the admin) for a short-lived signed address, and app.js
imports the editor from there. The address names its admin and is checked again when the file is
fetched; an expired, forged or no longer admin address answers 404."""

import re

from aiohttp import web

from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from shop_bot.webapp import signed
from shop_bot.webapp.keys import CONFIG, MAKER, USER_ID
from shop_bot.webapp.static_files import PREFIX, STATIC

PATH = "/owner/"
FILES = ("editor.js", "sheet.js", "scenarios.js", "samples-edit.js", "room-editor.js")
TTL = 600  # seconds the address stays valid: enough to import the editor once
# A relative import of a public module points at its versioned public file, so the editor shares
# the page's own module instances (i18n texts, the api client); the owner files stay here.
LOCAL = re.compile(r"""(\bfrom\s*['"])\./(?!(?:editor|sheet|scenarios|room-editor)\.js['"])""")


PURPOSE = b"owner-js:"


def sign(token: str, user_id: int, now: float | None = None) -> str:
    return signed.sign(PURPOSE, token, user_id, TTL, now)


def _user(token: str, address: str) -> int | None:
    """The admin the address was signed for, if it is genuine and still valid."""
    return signed.verify(PURPOSE, token, address)


async def module_url(request: web.Request) -> web.Response:
    """/api/admin/module: where this admin imports the editor from."""
    token = request.app[CONFIG].bot_token.get_secret_value()
    return web.json_response({"url": f"{PATH}{sign(token, request[USER_ID])}/editor.js"})


async def owner_file(request: web.Request) -> web.Response:
    name, app = request.match_info["name"], request.app
    user_id = _user(app[CONFIG].bot_token.get_secret_value(), request.match_info["signed"])
    if name not in FILES or user_id is None:
        raise web.HTTPNotFound
    async with app[MAKER]() as session:
        if not await admins.is_admin(Uow(session), app[CONFIG], user_id):
            raise web.HTTPNotFound
    code = (STATIC / "js" / name).read_text(encoding="utf-8")
    code = LOCAL.sub(rf"\g<1>/{PREFIX}js/", code)
    return web.Response(text=code, content_type="text/javascript")


def add_routes(app: web.Application) -> None:
    app.router.add_get("/api/admin/module", module_url)
    app.router.add_get(PATH + "{signed}/{name}", owner_file)
