"""The owner's switch for the games Mini App: «🎡 Игра для всех» in «🍀 Зона удачи».

It is off until the owner turns it on. While it is off, or the wheel itself is off, the game is
closed to the players: every «Играть» the bot gives in Telegram shows the bot's own screen
«Идут технические работы» (handlers/user/games.py, `game_soon`) instead of opening the game
(`games_url` is empty), and with the switch off the game's endpoints answer 404. Admins pass
anyway: the owner tries the game (its button is in «🍀 Зона удачи») before opening it."""

from shop_bot.repos.uow import Uow

SWITCH = "new_games_enabled"


def url(webapp_url: str) -> str:
    """The game's page, served by the bot itself (webapp/next_game.py)."""
    return webapp_url.rstrip("/") + "/next/"


def opened(is_admin: bool, switch: str) -> bool:
    """`is_open` with the switch's setting already read (view.state reads it with the others)."""
    return is_admin or switch == "1"


async def is_open(uow: Uow, is_admin: bool) -> bool:
    return opened(is_admin, await uow.settings.get(SWITCH))


async def wheel_on(uow: Uow) -> bool:
    """The game is the wheel only: while the wheel itself is off there is nothing to open."""
    wheel = await uow.games.game_by_kind("wheel")
    return wheel is not None and wheel.enabled


async def games_url(uow: Uow, webapp_url: str, is_admin: bool = False) -> str:
    """The address «Играть» in Telegram opens (the games screen, the welcome, the reminder, the
    newbie's messages, a broadcast's button), or "" while the game is closed to this person (or
    the bot has no address). An admin always gets it."""
    if webapp_url and (is_admin or (await is_open(uow, False) and await wheel_on(uow))):
        return url(webapp_url)
    return ""
