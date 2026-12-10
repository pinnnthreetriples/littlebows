"""Which messenger a user id belongs to.

Telegram ids stay below 2**52; Discord snowflakes are above 4.8e16 (2**55 and up for decades).
So one number tells the two apart and both live in `users`. Between them, from 2**52 to 2**53,
are the guests of the web version: visitors without Telegram (services/web_guests.py). They are
Telegram users to the bot, and what it sends them is shown on the site (webchat/guests.py)."""

from typing import Literal

DISCORD_MIN = 2**54
GUEST_MIN, GUEST_MAX = 2**52, 2**53  # 2**53: the page's JavaScript still counts it exactly

Platform = Literal["tg", "dc"]


def platform_of(user_id: int) -> Platform:
    return "dc" if user_id >= DISCORD_MIN else "tg"


def is_discord(user_id: int) -> bool:
    return user_id >= DISCORD_MIN


def is_web_guest(user_id: int) -> bool:
    return GUEST_MIN <= user_id < GUEST_MAX
