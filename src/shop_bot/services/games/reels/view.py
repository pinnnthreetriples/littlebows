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
from shop_bot.services.games.reels.draw import drawable
from shop_bot.services.games.reels.economics import FREE, average
from shop_bot.services.games.reels.givers import GIVERS
from shop_bot.services.games.reels.grid import lines
from shop_bot.services.games.reels.shut import coupon_closed_now
from shop_bot.services.games.sale import SALE_TIMEOUT
from shop_bot.services.games.streak import coupon_of, gift_for
from shop_bot.services.lifetime import utc_now
from shop_bot.services.video_starter import capacity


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


async def gears_json(
    uow: Uow, user_id: int, now: datetime | None = None, *, day: str | None = None
) -> dict[str, int | bool] | None:
    """The round of gears that waits for the player, if there is one. When temporary closures
    suspend gears, returns the same round with `paused=True` so the client preserves the caught
    count without applying gears to ordinary spins until restrictions lift."""
    waiting = await gears.open_round(uow, user_id)
    if waiting is None:
        return None
    paused = False
    prizes = await uow.reels.prizes.all()
    if prizes:
        videos = {kind for kind, giver in GIVERS.items() if giver.videos}
        found = drawable(prizes, await capacity(uow, user_id), GIVERS.keys(), videos)
        gone = [prize for prize in prizes if prize not in found]
        extra = day is not None and coupon_of(await gift_for(uow, user_id, day)) > 0
        closed = await coupon_closed_now(uow, prizes, user_id, now or utc_now(), extra_coupon=extra)
        if gears.paused_by_closure(prizes, gone, closed):
            paused = True
    result: dict[str, int | bool] = {"round": waiting, "all": gears.ALL, "step": gears.STEP}
    if paused:
        result["paused"] = True
    return result


async def waits(uow: Uow, user_id: int, now: datetime) -> list[GamePlay]:
    """The player's spins whose videos or chests he left with no answer, the oldest first."""
    return await uow.reels.spins.waiting(user_id, now - HOLD_TIMEOUT, now - SALE_TIMEOUT)
