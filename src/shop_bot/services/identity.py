"""Which messenger a user id belongs to.

Telegram ids stay below 2**52; Discord snowflakes are above 4.8e16 (2**55 and up for decades).
So one number tells the two apart and both live in `users`."""

from typing import Literal

DISCORD_MIN = 2**54

Platform = Literal["tg", "dc"]


def platform_of(user_id: int) -> Platform:
    return "dc" if user_id >= DISCORD_MIN else "tg"


def is_discord(user_id: int) -> bool:
    return user_id >= DISCORD_MIN
