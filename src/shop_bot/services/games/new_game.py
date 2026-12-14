"""The owner's switch for the new games Mini App (the wheel's deck of won videos, the secret room,
the star wallet): «🆕 Новая игра» in «🍀 Зона удачи».

It is off until the owner turns it on. While it is off the players see nothing new: «🎮 Играть»
opens the old Mini App and the new endpoints answer 404; on, «🎮 Играть» opens the new one. Admins
pass anyway: the owner tries the new game in Telegram (its button is in «🍀 Зона удачи») before
turning it on for everyone."""

from shop_bot.repos.uow import Uow

SWITCH = "new_games_enabled"


def url(webapp_url: str) -> str:
    """The new game's page, served by the bot itself (webapp/next_game.py)."""
    return webapp_url.rstrip("/") + "/next/"


async def is_open(uow: Uow, is_admin: bool) -> bool:
    return is_admin or await uow.settings.get_bool(SWITCH)
