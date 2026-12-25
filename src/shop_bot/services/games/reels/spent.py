"""What a spin of «Барабаны» spends: the try every game would take (spend.py). Never the game's
stars at once, as the wheel may: they buy tries (tries_for_stars.py), which come here like any
other."""

from dataclasses import dataclass

from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.spend import NO_TRIES, NoTries, source_of
from shop_bot.services.i18n import t


@dataclass(frozen=True)
class Spent:
    """The try a spin takes: its source and the day for the day's free try. `before` is what the
    player had spent in the games before a bought try was taken: what the spin really cost is what
    it adds to that."""

    source: str
    free_day: str | None
    before: int = 0

    async def cost(self, uow: Uow, user_id: int) -> int:
        """The stars the spin really cost, once its play is flushed: the play is in the player's
        spending by then. 0 for a try bought with the game's stars: they were spent when it was
        bought."""
        return await uow.gifts.spent(user_id) - self.before if self.source == BOUGHT else 0


async def choose(uow: Uow, user: User, day: str) -> Spent:
    """Which try the spin will take; refuses when there is none. Nothing is taken yet."""
    free = not await uow.games.has_free_play(user.id, day)
    source, _stars = await source_of(uow, user, free, pay=None)
    before = await uow.gifts.spent(user.id) if source == BOUGHT else 0
    return Spent(source, day if free else None, before)


async def take(uow: Uow, user: User, spent: Spent) -> None:
    """Takes the try; the free one is taken by the play's `day`."""
    if spent.free_day is None and await uow.users.take_try(user.id, spent.source) != spent.source:
        raise NoTries(t(NO_TRIES))
