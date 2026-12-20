"""Who a user id belongs to.

Telegram ids stay below 2**52. From 2**52 to 2**53 are the guests of the web version: visitors
without Telegram (services/web_guests.py). They are Telegram users to the bot, and what it sends
them is shown on the site (webchat/guests.py)."""

from shop_bot.services.i18n import mark, t

GUEST_MIN, GUEST_MAX = 2**52, 2**53  # 2**53: the page's JavaScript still counts it exactly
# A site guest has no name: texts greet them and admins see them by it (webchat/updates.py).
GUEST_NAME = mark("Анон с сайта")


def is_web_guest(user_id: int) -> bool:
    return GUEST_MIN <= user_id < GUEST_MAX


def shown_name(first_name: str) -> str:
    """The name a text greets the person by: a site guest's stored one in their language."""
    return t(GUEST_NAME) if first_name == GUEST_NAME else first_name
