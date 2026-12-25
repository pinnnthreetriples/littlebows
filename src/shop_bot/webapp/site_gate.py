"""Data sent to the Mini App when opened from the website so it prompts to continue in Telegram."""

from aiogram.exceptions import TelegramAPIError
from aiohttp import web

from shop_bot.repos.uow import Uow
from shop_bot.services.games.shapes.state import TelegramOnly
from shop_bot.services.identity import is_web_guest
from shop_bot.services.seed_web import VIDEO_KEY
from shop_bot.services.web_guests import PLAY_PREFIX, PLAY_START, adopt_link
from shop_bot.webapp.keys import BOT, CONFIG, ON_SITE, UOW, USER_ID

DEFAULT_SUPPORT_URL = "https://t.me/lbwssupport"


async def support_url(uow: Uow) -> str:
    """Returns the first `url:` button link on `web_video` screen, or the default support link."""
    screen = await uow.screens.get(VIDEO_KEY)
    if screen is not None:
        for button in screen.buttons:
            if button.visible and button.action.startswith("url:"):
                return button.action.removeprefix("url:")
    return DEFAULT_SUPPORT_URL


async def telegram_only(request: web.Request) -> TelegramOnly | None:
    """Returns Telegram deep-link info for site sessions, or None for Telegram clients."""
    if not request[ON_SITE]:
        return None
    username = ""
    try:
        username = (await request.app[BOT].me()).username or ""
    except (TelegramAPIError, OSError):
        pass
    user_id = request[USER_ID]
    url = ""
    if username:
        if is_web_guest(user_id):
            token = request.app[CONFIG].bot_token.get_secret_value()
            url = adopt_link(username, token, user_id, prefix=PLAY_PREFIX)
        else:
            url = f"https://t.me/{username}?start={PLAY_START}"
    return {"url": url, "support_url": await support_url(request[UOW])}
