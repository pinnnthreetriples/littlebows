"""The owner's editor code, served only to admins.

editor.js, sheet.js and scenarios.js describe the game settings players must not see, so they are not public
files (static_files.PRIVATE). A module import cannot carry the initData header, so an admin first
asks /api/admin/module (api_guard checks the admin) for a short-lived signed address, and app.js
imports the editor from there. The address names its admin and is checked again when the file is
fetched; an expired, forged or no longer admin address answers 404."""

import hashlib
import hmac
import re
import time

from aiohttp import web

from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from shop_bot.webapp.keys import CONFIG, MAKER, USER_ID
from shop_bot.webapp.static_files import PREFIX, STATIC

PATH = "/owner/"
FILES = ("editor.js", "sheet.js", "scenarios.js")  # what only the editor imports
TTL = 600  # seconds the address stays valid: enough to import the editor once
# A relative import of a public module points at its versioned public file, so the editor shares
# the page's own module instances (i18n texts, the api client); the owner files stay here.
LOCAL = re.compile(r"""(\bfrom\s*['"])\./(?!(?:editor|sheet|scenarios)\.js['"])""")


def _signature(token: str, user_id: int, until: int) -> str:
    key = hashlib.sha256(b"owner-js:" + token.encode()).digest()
    return hmac.new(key, f"{user_id}.{until}".encode(), hashlib.sha256).hexdigest()


def sign(token: str, user_id: int, now: float | None = None) -> str:
    until = int(time.time() if now is None else now) + TTL
    return f"{user_id}.{until}.{_signature(token, user_id, until)}"


def _user(token: str, signed: str) -> int | None:
    """The admin the address was signed for, if it is genuine and still valid."""
    parts = signed.split(".")
    if len(parts) != 3 or not parts[0].isdigit() or not parts[1].isdigit():
        return None
    user_id, until = int(parts[0]), int(parts[1])
    if until < time.time() or not hmac.compare_digest(parts[2], _signature(token, user_id, until)):
        return None
    return user_id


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
