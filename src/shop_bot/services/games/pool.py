"""A prize pool as a play sees it: what is in it and what the archive can still pay out."""

from collections.abc import Hashable, Iterable
from dataclasses import dataclass

from shop_bot.db.models.games import GamePrize
from shop_bot.repos.uow import Uow
from shop_bot.services.games.roll import GEM_BUCKETS, price_ranks
from shop_bot.services.video_starter import capacity

BIG_DISCOUNT = 50  # from this percent a discount looks «epic», below it «rare»
# The new Mini App's wheel is drawn with as many sectors as the pool has different prizes (the
# server sends them, view.py), at most this many (editor.py): duplicates of one prize share its
# sector. The least is editor.MIN_SECTORS (2 prizes): a shorter list is drawn as it is, unpadded.
WHEEL_SECTORS = 12

Kind = tuple[int, int, int]  # what a prize gives the player: (videos, tries, discount percent)
Sector = tuple[Kind, bool]  # what a sector is told apart by: the kind, and a discount's coupon


def kind_of(prize: GamePrize) -> Kind:
    return prize.videos_count, prize.tries_count, prize.discount_pct or 0


def sector_of(kind: Kind, coupon: bool) -> Sector:
    """The sector of a prize of `kind`: a discount as chests and as a coupon are two sectors."""
    return kind, bool(kind[2] and coupon)


def sector_key(prize: GamePrize) -> Sector:
    return sector_of(kind_of(prize), prize.coupon)


def sector_groups(prizes: list[GamePrize]) -> list[list[GamePrize]]:
    """The wheel's sectors: prizes that give the player the same (sector_key) are one sector, in
    the order the first of them appears in `prizes`."""
    groups: dict[Sector, list[GamePrize]] = {}
    for prize in prizes:
        groups.setdefault(sector_key(prize), []).append(prize)
    return list(groups.values())


def sectors_over(sectors: Iterable[Hashable]) -> int:
    """How many different prizes among `sectors` (sector_key) the wheel has no sector for."""
    return max(len(set(sectors)) - WHEEL_SECTORS, 0)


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
        """The place of each prize by value: 0 the smallest. Empty, then a try, then videos. A
        discount is not among them: adding one never moves another prize's place (its colour)."""
        valued = [p for p in self.prizes if not p.discount_pct]
        return price_ranks({p.id: p.videos_count * 2 + bool(p.tries_count) for p in valued})

    def place(self, prize: GamePrize) -> tuple[int, int]:
        """(rank, number of ranks) of `prize`: what its rarity and its animation are made from
        (roll.gems, roll.animation). A discount has a place of its own, by its size."""
        if prize.discount_pct:
            return (2 if prize.discount_pct >= BIG_DISCOUNT else 1), GEM_BUCKETS
        ranks = self.ranks()
        return ranks[prize.id], len(ranks)

    def sectors(self) -> list[list[GamePrize]]:
        """The sectors of the new wheel, made from every prize of the pool (not only the drawable
        ones): their places stay put while the archive runs low, a prize it cannot pay out has
        chance 0 there."""
        return sector_groups(self.prizes)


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
    """The prizes of the enabled pool while a game is on: what the players may draw from."""
    if not await uow.games.games(only_enabled=True):
        return []
    return [await uow.games.prizes(tier.id) for tier in await uow.games.tiers(only_enabled=True)]


def any_worth_playing(tiers: list[list[GamePrize]], stock: int) -> bool:
    """A tier of `enabled_prizes` worth opening with an archive of `stock` videos."""
    return any(pool_of(prizes, stock).worth_playing() for prizes in tiers)


async def any_playable(uow: Uow, user_id: int | None = None) -> bool:
    """An enabled game with something the archive can pay out: without one there is nothing to
    open (the Mini App offers such a game's tiers only when they are worth playing)."""
    tiers = await enabled_prizes(uow)
    return bool(tiers) and any_worth_playing(tiers, await capacity(uow, user_id))
