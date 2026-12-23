"""Turns off the hidden limits of the free game (services/games/policy.py) and the newbies'
scenarios (services/games/scenarios.py) for tests of something else: plays there give what the
pool draws, however many videos the player won already and whether or not they are new."""

from shop_bot.repos.uow import Uow
from shop_bot.services.games.limits import KEYS


async def set_enabled(uow: Uow, scenario_id: int, enabled: bool) -> None:
    """A scenario switched without the editor's checks: a test may need one it would refuse."""
    scenario = await uow.scenarios.scenario(scenario_id)
    assert scenario is not None
    scenario.enabled = enabled
    await uow.flush()


async def limits_off(uow: Uow) -> None:
    for key in KEYS.values():
        await uow.settings.set(key, "0")
    await scenarios_off(uow)


async def scenarios_off(uow: Uow) -> None:
    """Only the scenarios: the editor then lets the owner delete the try prizes they play."""
    for scenario in await uow.scenarios.scenarios():
        await set_enabled(uow, scenario.id, False)
