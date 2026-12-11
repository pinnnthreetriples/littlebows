"""The web chat's emoji pictures: Premium's custom emoji (`/w/emoji/v2/custom/<id>.webp`) and the
ordinary emoji's animations (`/w/emoji/v2/anim/<key>.webp`, animated.py).

They are plain addresses for an <img>, asked without a session: a picture never changes, so the
browser keeps it for a year (static_files.py) and a reload draws it at once. The ".webp" lets
Cloudflare keep them too (it keeps by the extension; a custom emoji that is a WEBM video is
served as one all the same), and the drawing's version (render.VERSION) changes the address when
the pictures change. A custom emoji the bot never showed on the site is 404 at once (store.py):
nobody can make the server fetch and draw an emoji of their own. Only a picture this server does
not keep yet costs a call to Telegram: those are counted per visitor's address (EMOJI_ASKS). An emoji without a picture is 404, and the page
keeps the plain emoji. The old addresses, without version and extension, still answer for a page
opened before a deploy."""

from pathlib import Path

from aiohttp import web

from shop_bot.webchat import animated, files, render
from shop_bot.webchat import emoji as stickers
from shop_bot.webchat.auth import address, refusal, signed_in
from shop_bot.webchat.keys import ANIMATED, CHAT, EMOJI, EMOJI_ASKS


def _picture(path: Path) -> web.FileResponse:
    return web.FileResponse(path, headers={"Content-Type": stickers.TYPES[path.suffix]})


async def custom_emoji(request: web.Request) -> web.StreamResponse:
    """A custom emoji's picture or video, by its id: only of an emoji the bot has shown."""
    emoji_id = request.match_info["id"]
    if not stickers.valid(emoji_id) or not await request.app[CHAT].store.knows(emoji_id):
        raise web.HTTPNotFound
    path = stickers.kept(emoji_id)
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
    path = stickers.kept(animated.name_of(key))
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
    drawn = f"/w/emoji/v{render.VERSION}"
    app.router.add_get(drawn + "/custom/{id}.webp", custom_emoji)
    app.router.add_get(drawn + "/anim/{key}.webp", animated_emoji)
    app.router.add_get("/w/emoji/custom/{id}", custom_emoji)
    app.router.add_get("/w/emoji/anim/{key}", animated_emoji)
    app.router.add_get("/w/api/anim", animated_keys)
