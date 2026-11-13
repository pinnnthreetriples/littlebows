"""Turns off the hidden limits of the free game (services/games/policy.py) for tests of something
else: plays there give what the pool draws, however many videos the player won already."""

from shop_bot.repos.uow import Uow
from shop_bot.services.games.limits import KEYS


async def limits_off(uow: Uow) -> None:
    for key in KEYS.values():
        await uow.settings.set(key, "0")
