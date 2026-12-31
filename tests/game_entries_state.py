"""The three states every «Играть» of the bot is tested in (services/games/new_game.py: games_url):
the owner's switch off, on with the wheel on, on with the wheel off."""

import pytest

from shop_bot.repos.uow import Uow
from shop_bot.services.games.new_game import SWITCH
from tests.video_stock import stock

URL = "https://games.test"
NEW = f"{URL}/next/"

# (switch, wheel, what «Играть» opens: "" is the bot's own screen «Идут технические работы»)
STATES = pytest.mark.parametrize(
    ("switch", "wheel", "expected"),
    [(False, True, ""), (True, True, NEW), (True, False, "")],
    ids=["switch-off", "switch-and-wheel-on", "wheel-off"],
)


async def set_games(uow: Uow, switch: bool, wheel: bool) -> None:
    """Something to win (three videos, a prize of one) and the state: with the wheel off another
    game is on, so there is still something to play."""
    await stock(uow, [f"https://mega.nz/{n}" for n in range(3)])
    for game in await uow.games.games():
        game.enabled = (game.kind == "wheel") == wheel
    tier = await uow.games.main_tier()
    for old in await uow.games.prizes(tier.id):
        await uow.games.delete_prize(old.id)
    await uow.games.add_prize(tier.id, 1)
    await uow.settings.set(SWITCH, "1" if switch else "0")
    await uow.commit()
