"""What the page gets about a spin of «Барабаны» besides the common body of a play (games/view.py)."""

from typing import Any

from shop_bot.db.models.games import GamePlay
from shop_bot.repos.uow import Uow
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.reels.grid import lines


async def reels_json(uow: Uow, play: GamePlay) -> dict[str, Any]:
    """What a spin of «Барабаны» showed; nothing for a play of another game."""
    spun = await uow.reels.spins.of_play(play.id)
    if spun is None:
        return {}
    return {
        "reels": {
            "grid": spun.grid,
            "lines": [{"path": line.path, "n": line.length} for line in lines(spun.grid)],
            "kind": spun.kind,
            "amount": spun.amount,
            "paid": play.source == BOUGHT,
            "ticket": play.source,
            "cost": spun.cost,
        }
    }
