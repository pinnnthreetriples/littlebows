"""A prize pool as a play sees it: what is in it and what the archive can still pay out."""

from dataclasses import dataclass

from shop_bot.db.models.games import GamePrize
from shop_bot.repos.uow import Uow
from shop_bot.services.games.roll import price_ranks
from shop_bot.services.video_starter import capacity


@dataclass(frozen=True)
class Pool:
    """A tier's prizes; the drawable ones are what a play draws from (and the wheel shows)."""

    prizes: list[GamePrize]
    drawable: list[GamePrize]

    def worth_playing(self) -> bool:
        """Something to open the game for: a drawable prize of videos. A try prize alone does not
        count (and the editor keeps a prize of videos in an enabled game): a game that only hands
        out tries while the archive is empty would just recycle the player's tries."""
        return any(p.weight > 0 and p.videos_count > 0 for p in self.drawable)

    def ranks(self) -> dict[int, int]:
        """The place of each prize by value: 0 the smallest. Empty, then a try, then videos."""
        return price_ranks({p.id: p.videos_count * 2 + bool(p.tries_count) for p in self.prizes})


def within_stock(prizes: list[GamePrize], stock: int) -> list[GamePrize]:
    """The prizes an archive of `stock` videos can pay out in full; an empty prize is always one."""
    return [p for p in prizes if p.videos_count <= stock]


async def drawable_prizes(
    uow: Uow, prizes: list[GamePrize], user_id: int | None = None
) -> list[GamePrize]:
    """The prizes the archive can pay out in full now."""
    return within_stock(prizes, await capacity(uow, user_id))


def pool_of(prizes: list[GamePrize], stock: int) -> Pool:
    """The pool of `prizes` for an archive of `stock` videos (see video_starter.capacity)."""
    return Pool(prizes, within_stock(prizes, stock))


async def load_pool(uow: Uow, tier_id: int, user_id: int | None = None) -> Pool:
    prizes = await uow.games.prizes(tier_id)
    return Pool(prizes, await drawable_prizes(uow, prizes, user_id))


async def enabled_prizes(uow: Uow) -> list[list[GamePrize]]:
    """The prizes of every enabled tier of every enabled game: what the players may draw from."""
    return [
        await uow.games.prizes(tier.id)
        for game in await uow.games.games(only_enabled=True)
        for tier in await uow.games.tiers(game.id, only_enabled=True)
    ]


def any_worth_playing(tiers: list[list[GamePrize]], stock: int) -> bool:
    """A tier of `enabled_prizes` worth opening with an archive of `stock` videos."""
    return any(pool_of(prizes, stock).worth_playing() for prizes in tiers)


async def any_playable(uow: Uow, user_id: int | None = None) -> bool:
    """An enabled game with something the archive can pay out: without one there is nothing to
    open (the Mini App offers such a game's tiers only when they are worth playing)."""
    tiers = await enabled_prizes(uow)
    return bool(tiers) and any_worth_playing(tiers, await capacity(uow, user_id))
