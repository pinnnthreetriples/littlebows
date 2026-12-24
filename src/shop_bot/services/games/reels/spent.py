"""What a spin of «Барабаны» spends: the try every game would take (spend.py), or game stars."""

from dataclasses import dataclass, replace

from shop_bot.db.models.room import StarMove
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.spend import NO_STARS, NO_TRIES, NoStars, NoTries, source_of
from shop_bot.services.i18n import t


@dataclass(frozen=True)
class Spent:
    """The try a spin takes: its source, the day for the day's free try, the stars it costs and,
    once taken, their ledger row. `before` is what the player had spent in the games before
    a bought try was taken: what the spin really cost is what it adds to that."""

    source: str
    free_day: str | None
    stars: int = 0
    paid: StarMove | None = None
    before: int = 0

    async def cost(self, uow: Uow, user_id: int) -> int:
        """The stars the spin really cost, once its play is flushed and its stars are paid: both
        are in the player's spending by then. 0 for a try bought with the game's stars: they were
        spent when it was bought (tries_for_stars.py)."""
        return await uow.gifts.spent(user_id) - self.before if self.source == BOUGHT else 0


async def choose(uow: Uow, user: User, day: str, pay: str | None, price: int | None) -> Spent:
    """Which try the spin will take; refuses when there is none. Nothing is taken yet."""
    free = not await uow.games.has_free_play(user.id, day)
    source, stars = await source_of(uow, user, free, pay, price)
    before = await uow.gifts.spent(user.id) if source == BOUGHT else 0
    return Spent(source, day if free else None, stars, before=before)


async def take(uow: Uow, user: User, spent: Spent) -> Spent:
    """Takes the try, or the stars it costs; the free try is taken by the play's `day`."""
    if spent.stars:
        paid = await uow.wallet.change(user.id, -spent.stars, "spin", told=False)
        if paid is None:
            raise NoStars(t(NO_STARS))
        return replace(spent, paid=paid)
    if spent.free_day is None and await uow.users.take_try(user.id, spent.source) != spent.source:
        raise NoTries(t(NO_TRIES))
    return spent
