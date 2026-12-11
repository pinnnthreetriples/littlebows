"""The web chat's emoji pictures: Premium's custom emoji (`/w/emoji/custom/<id>`) and the
ordinary emoji's animations (`/w/emoji/anim/<key>`, animated.py).

They are plain addresses for an <img>, asked without a session: a picture never changes, so the
browser keeps it for a year (static_files.py) and a reload draws it at once. Only a picture this
server does not keep yet costs a call to Telegram: those are counted per visitor's address
(EMOJI_ASKS). An emoji without a picture is 404, and the page keeps the plain emoji."""

from pathlib import Path

from aiohttp import web

from shop_bot.webchat import animated, files
from shop_bot.webchat import emoji as stickers
from shop_bot.webchat.auth import address, refusal, signed_in
from shop_bot.webchat.keys import ANIMATED, EMOJI, EMOJI_ASKS


def _picture(path: Path) -> web.FileResponse:
    return web.FileResponse(path, headers={"Content-Type": stickers.TYPES[path.suffix]})


async def custom_emoji(request: web.Request) -> web.StreamResponse:
    """A custom emoji's picture or video, by its id."""
    emoji_id = request.match_info["id"]
    if not stickers.valid(emoji_id):
        raise web.HTTPNotFound
    path = await request.app[EMOJI].kept(emoji_id)
    if path is None:
        if not request.app[EMOJI_ASKS].allow(address(request)):
            return refusal(429, "slow")
        try:
            path = await request.app[EMOJI].path(emoji_id)
        except files.Missing as error:
            raise web.HTTPNotFound from error
    return _picture(path)


async def animated_emoji(request: web.Request) -> web.StreamResponse:
    """An ordinary emoji's animation, by its key."""
    key = request.match_info["key"]
    if not animated.valid(key):
        raise web.HTTPNotFound
    path = await request.app[EMOJI].kept(animated.name_of(key))
    if path is None:
        if not request.app[EMOJI_ASKS].allow(address(request)):
            return refusal(429, "slow")
        try:
            path = await request.app[ANIMATED].path(key)
        except files.Missing as error:
            raise web.HTTPNotFound from error
    return _picture(path)


@signed_in
async def animated_keys(request: web.Request) -> web.Response:
    """The emoji that have Telegram's animation; the page draws only these. While Telegram gives
    none the answer is 503, which no browser keeps (static_files.py)."""
    keys = await request.app[ANIMATED].keys()
    return web.json_response({"keys": keys}, status=200 if keys else 503)


def add_routes(app: web.Application) -> None:
    app.router.add_get("/w/emoji/custom/{id}", custom_emoji)
    app.router.add_get("/w/emoji/anim/{key}", animated_emoji)
    app.router.add_get("/w/api/anim", animated_keys)
