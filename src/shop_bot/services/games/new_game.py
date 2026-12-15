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


def opened(is_admin: bool, switch: str) -> bool:
    """`is_open` with the switch's setting already read (view.state reads it with the others)."""
    return is_admin or switch == "1"


async def is_open(uow: Uow, is_admin: bool) -> bool:
    return opened(is_admin, await uow.settings.get(SWITCH))


async def wheel_on(uow: Uow) -> bool:
    """The new Mini App is the wheel only: while the wheel itself is off, «🎮 Играть» keeps opening
    the old one (where the other games are)."""
    wheel = await uow.games.game_by_kind("wheel")
    return wheel is not None and wheel.enabled
