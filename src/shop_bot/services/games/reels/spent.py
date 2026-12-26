"""What a spin of «Барабаны» spends: the try every game would take (spend.py). Never the stars of the
account at once: they buy tries (tries_for_stars.py), which come here like any other."""

from dataclasses import dataclass, replace

from shop_bot.db.models.room import StarMove, TryKeyMove
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.games import spend
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.spend import source_of


@dataclass(frozen=True)
class Spent:
    """The try a spin takes: its source, the day for the day's free try and, once taken, the ledger
    row of the won or bought one. `before` is what the player had spent in the games before a bought
    try was taken: what the spin really cost is what it adds to that. `account`: the stars of his
    account the try was bought for."""

    source: str
    free_day: str | None
    before: int = 0
    paid: StarMove | TryKeyMove | None = None
    account: int = 0

    async def price(self, uow: Uow, user_id: int) -> dict[str, int]:
        """The stars the spin cost, once its play is flushed (the play is in the player's spending by
        then): the money's `cost` and, `returned`, the account's. A spin took one try, so never both:
        which of his tries a player spent on videos is not kept, and the money's share may stand at a
        play that took a try of the account."""
        cost = await uow.gifts.spent(user_id) - self.before if self.source == BOUGHT else 0
        return {"cost": cost, "returned": 0 if cost else self.account}


async def choose(uow: Uow, user: User, day: str) -> Spent:
    """Which try the spin will take; refuses when there is none. Nothing is taken yet."""
    free = not await uow.games.has_free_play(user.id, day)
    source, _stars = await source_of(uow, user, free, pay=None)
    before = await uow.gifts.spent(user.id) if source == BOUGHT else 0
    return Spent(source, day if free else None, before)


async def take(uow: Uow, user: User, spent: Spent) -> Spent:
    """Takes the try; the free one is taken by the play's `day`."""
    had = user.account_stars
    paid = await spend.take(uow, user.id, spent.source, stars=0)
    return replace(spent, paid=paid, account=had - user.account_stars)
