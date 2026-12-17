"""The player's own Telegram photo for the Mini App's profile.

The page may show no pictures from other sites (its CSP), so the server fetches the player's newest
profile photo through the bot and hands it over. No photo, a player who is not a Telegram one
(Discord, a site guest) or Telegram failing all answer 204: the page then keeps the initial.
"""

from aiogram.exceptions import TelegramAPIError
from aiohttp import web

from shop_bot.services.identity import is_discord, is_web_guest
from shop_bot.webapp.keys import BOT, USER_ID

SIZE = 160  # px: the smallest of Telegram's sizes still sharp on the 60 px avatar of a 2x screen
NONE = 204


async def get_photo(request: web.Request) -> web.Response:
    user_id = request[USER_ID]
    if is_discord(user_id) or is_web_guest(user_id):
        return web.Response(status=NONE)
    bot = request.app[BOT]
    try:
        found = await bot.get_user_profile_photos(user_id, limit=1)
        if not found.photos:
            return web.Response(status=NONE)
        sizes = found.photos[0]
        pick = next((s for s in sizes if s.width >= SIZE), sizes[-1])
        data = await bot.download(pick.file_id)
    except (TelegramAPIError, OSError):
        return web.Response(status=NONE)
    if data is None:
        return web.Response(status=NONE)
    return web.Response(body=data.read(), content_type="image/jpeg")


def add_routes(app: web.Application) -> None:
    app.router.add_get("/api/photo", get_photo)
