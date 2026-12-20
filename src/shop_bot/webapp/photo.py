"""The player's own Telegram photo for the Mini App's profile.

The page may show no pictures from other sites (its CSP), so the server fetches the player's newest
profile photo through the bot and hands it over. No photo, a player who is not a Telegram one
(Discord, a site guest) or Telegram failing all answer 204: the page then keeps the initial.
"""

import time
from collections import OrderedDict

from aiogram.exceptions import TelegramAPIError
from aiohttp import web

from shop_bot.services.identity import is_discord, is_web_guest
from shop_bot.webapp.keys import BOT, PHOTO_CACHE, USER_ID

SIZE = 160  # px: the smallest of Telegram's sizes still sharp on the 60 px avatar of a 2x screen
NONE = 204
CACHE_MAX = 500
CACHE_TTL = 6 * 3600


def _cache_get(
    cache: OrderedDict[int, tuple[float, bytes | None]], user_id: int
) -> tuple[bool, bytes | None]:
    entry = cache.get(user_id)
    if entry is None:
        return False, None
    expires, payload = entry
    if time.monotonic() >= expires:
        cache.pop(user_id, None)
        return False, None
    cache.move_to_end(user_id)
    return True, payload


def _cache_put(
    cache: OrderedDict[int, tuple[float, bytes | None]], user_id: int, payload: bytes | None
) -> None:
    cache[user_id] = (time.monotonic() + CACHE_TTL, payload)
    cache.move_to_end(user_id)
    while len(cache) > CACHE_MAX:
        cache.popitem(last=False)


async def get_photo(request: web.Request) -> web.Response:
    user_id = request[USER_ID]
    if is_discord(user_id) or is_web_guest(user_id):
        return web.Response(status=NONE)
    cache = request.app[PHOTO_CACHE]
    hit, cached = _cache_get(cache, user_id)
    if hit:
        return (
            web.Response(status=NONE)
            if cached is None
            else web.Response(body=cached, content_type="image/jpeg")
        )
    bot = request.app[BOT]
    try:
        found = await bot.get_user_profile_photos(user_id, limit=1)
        if not found.photos:
            _cache_put(cache, user_id, None)
            return web.Response(status=NONE)
        sizes = found.photos[0]
        pick = next((s for s in sizes if s.width >= SIZE), sizes[-1])
        data = await bot.download(pick.file_id)
    except (TelegramAPIError, OSError):
        return web.Response(status=NONE)
    if data is None:
        _cache_put(cache, user_id, None)
        return web.Response(status=NONE)
    body = data.read()
    _cache_put(cache, user_id, body)
    return web.Response(body=body, content_type="image/jpeg")


def add_routes(app: web.Application) -> None:
    app.router.add_get("/api/photo", get_photo)
