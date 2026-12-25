"""A game that is gone but was played: its row stays for its plays (migration zp1nodice)."""

from shop_bot.db.models.games import Game
from shop_bot.repos.uow import Uow

TITLE = "Кости"


async def gone_game(uow: Uow) -> int:
    """Its id. Switched on: what hides it is that the code does not know it, not the switch."""
    game = Game(kind="dice", title=TITLE, enabled=True, sort=2)
    uow.add(game)
    await uow.flush()
    return game.id
