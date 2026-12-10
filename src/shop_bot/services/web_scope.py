"""Whether the code runs for the web version of the bot (webchat/), and for which user.

The web chat drives the bot's own handlers. While it does, `WEB_USER` holds the user, so the few
places that must act differently can tell: the screens of the web chat are remembered apart
from the Telegram ones (live_screen.py) and an admin is an ordinary buyer there
(middlewares/context.py). Tasks the handlers start inherit it."""

from contextvars import ContextVar

WEB_USER: ContextVar[int | None] = ContextVar("web_user", default=None)


def web_user() -> int | None:
    return WEB_USER.get()


def in_web() -> bool:
    return WEB_USER.get() is not None
