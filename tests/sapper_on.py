"""Opens «Сапёр» to the players (services/games/sapper.py) for tests that play it as one."""

from shop_bot.repos.uow import Uow
from shop_bot.services.games.sapper import SWITCHES


async def sapper_on(uow: Uow) -> None:
    for key in SWITCHES:
        await uow.settings.set(key, "1")
