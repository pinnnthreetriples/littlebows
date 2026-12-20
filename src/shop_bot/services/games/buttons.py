"""Buttons that lead into the games Mini App, shared by the games screen and the reminder."""

from shop_bot.services.i18n import mark, t
from shop_bot.services.render import BtnSpec, Rows

PLAY = mark("🎮 Играть")
WHEEL_BUTTON = "sys:wheel"  # an old button of the games screen: always hidden


def play_slot(url: str) -> Rows:
    """The «🎮 Играть» button that opens the Mini App at `url`."""
    return [[BtnSpec(t(PLAY), web_app=url, style="success")]]
