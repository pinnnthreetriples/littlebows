"""A prize pool as a play sees it: what is in it and what the archive can still pay out."""

from dataclasses import dataclass

from shop_bot.db.models.games import GamePrize
from shop_bot.repos.uow import Uow
from shop_bot.services.games.roll import price_ranks


@dataclass(frozen=True)
class Pool:
    """A tier's prizes; the drawable ones are what a play draws from (and the wheel shows)."""

    prizes: list[GamePrize]
    drawable: list[GamePrize]

    def worth_playing(self) -> bool:
        return any(p.weight > 0 and p.videos_count > 0 for p in self.drawable)

    def ranks(self) -> dict[int, int]:
        """The place of each prize by number of videos: 0 the smallest."""
        return price_ranks({p.id: p.videos_count for p in self.prizes})


async def drawable_prizes(uow: Uow, prizes: list[GamePrize]) -> list[GamePrize]:
    """The prizes the archive can pay out in full now; an empty prize is always one of them."""
    stock = await uow.videos.count()
    return [p for p in prizes if p.videos_count <= stock]


async def load_pool(uow: Uow, tier_id: int) -> Pool:
    prizes = await uow.games.prizes(tier_id)
    return Pool(prizes, await drawable_prizes(uow, prizes))


async def any_playable(uow: Uow) -> bool:
    """An enabled game with something to win: without one there is nothing to open."""
    for game in await uow.games.games(only_enabled=True):
        if await uow.games.has_prized_tier(game.id):
            return True
    return False
