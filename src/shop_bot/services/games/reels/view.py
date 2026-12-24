"""What the page gets of «Барабаны» besides the common body of a play (games/view.py)."""

from collections.abc import Sequence
from datetime import datetime
from typing import Any

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.reels import EMPTY, ReelPrize
from shop_bot.repos.uow import Uow
from shop_bot.services.games.hold import HOLD_TIMEOUT
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.reels import gears
from shop_bot.services.games.reels.economics import FREE, average
from shop_bot.services.games.reels.grid import lines
from shop_bot.services.games.sale import SALE_TIMEOUT


async def reels_json(uow: Uow, play: GamePlay) -> dict[str, Any]:
    """What a spin of «Барабаны» showed; nothing for a play of another game. `gears.next` belongs to
    the player and not to the spin: api_reels.py puts it in while the reels are open to him."""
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
            "gears": {
                "offered": spun.offers,
                "used": spun.gears if spun.round_of is not None else None,
                "added": spun.added,
                "next": None,
            },
        }
    }


def prizes_json(prizes: Sequence[ReelPrize]) -> list[dict[str, Any]]:
    """What can be won, with its chance for a free or won try and for a bought one."""
    free, bought = (average(prizes, source).chances for source in (FREE, BOUGHT))
    return [
        {
            "kind": prize.kind,
            "amount": prize.amount,
            "symbol": prize.symbol,
            "length": prize.length,
            "rows": prize.rows,
            "free": free_chance,
            "bought": bought_chance,
        }
        for prize, free_chance, bought_chance in zip(prizes, free, bought, strict=True)
        if prize.kind != EMPTY and (free_chance or bought_chance)
    ]


async def gears_json(uow: Uow, user_id: int) -> dict[str, int] | None:
    """The round of gears that waits for the player, if there is one."""
    waiting = await gears.open_round(uow, user_id)
    return None if waiting is None else {"round": waiting, "all": gears.ALL, "step": gears.STEP}


async def waits(uow: Uow, user_id: int, now: datetime) -> list[GamePlay]:
    """The player's spins whose videos or chests he left with no answer, the oldest first."""
    return await uow.reels.spins.waiting(user_id, now - HOLD_TIMEOUT, now - SALE_TIMEOUT)
