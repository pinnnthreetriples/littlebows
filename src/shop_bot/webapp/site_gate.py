"""Telegram deep-links for site visitors trying to open the Mini App."""

from shop_bot.services.i18n import mark
from shop_bot.services.identity import is_web_guest
from shop_bot.services.web_guests import PLAY_PREFIX, PLAY_START, adopt_link

PLAY_IN_TELEGRAM = mark("Играть можно только в Telegram.")


def play_url(username: str, token: str, user_id: int) -> str:
    """Returns the Telegram deep-link into the bot's `web_play` screen for this web user."""
    if not username:
        return ""
    if is_web_guest(user_id):
        return adopt_link(username, token, user_id, prefix=PLAY_PREFIX)
    return f"https://t.me/{username}?start={PLAY_START}"
