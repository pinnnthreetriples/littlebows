"""The owner's switch for the new games Mini App (the wheel's deck of won videos, the secret room,
the star wallet): «🆕 Новая игра» in «🍀 Зона удачи».

It is off until the owner turns it on. While it is off the players see nothing new: the bot shows
them the old Mini App and the new endpoints answer 404. Admins pass anyway, so the owner can try the
new game in Telegram before turning it on for everyone."""

from shop_bot.repos.uow import Uow

SWITCH = "new_games_enabled"


def opened(is_admin: bool, switch: str) -> bool:
    """`is_open` with the switch's setting already read (view.state reads it with the others)."""
    return is_admin or switch == "1"


async def is_open(uow: Uow, is_admin: bool) -> bool:
    return opened(is_admin, await uow.settings.get(SWITCH))
