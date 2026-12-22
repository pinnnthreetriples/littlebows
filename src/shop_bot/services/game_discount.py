"""A discount won in a game: a percent off ONE purchase of regular videos (any count in one
invoice), for 24 hours from the win. Not for premium videos, full access or tries.

Its money side is a personal promo code, like the newbie's discount (services/personal_discount.py):
the invoice freezes the price, only a paid invoice uses the code up, a refund before the videos
are given returns it, and the buyer never types it. A player wins as many as the games give, each
with its own code and its own 24 hours. They never add up: one purchase takes the biggest discount
the buyer has (`own`, asked by payables.discount_for) — of equal ones the one that ends first, so
the other is still there for the next purchase.

A won discount is not the newbie's personal discount: it neither uses that one up nor takes the
newbie's offer away (repos/discounts.py `owns_a_code` does not count its code)."""

from collections.abc import Iterable
from datetime import datetime, timedelta

from shop_bot.db.models.discounts import WonDiscount
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import PromoCode
from shop_bot.repos.uow import Uow
from shop_bot.services.personal_discount import SCOPE, Active, active
from shop_bot.services.promo import generate, refusal

HOURS = 24


async def grant(
    uow: Uow, play: GamePlay, percent: int, now: datetime, *, prize: bool = True
) -> WonDiscount:
    """Gives the player of `play` the discount it won, ending HOURS after `now` (UTC). The caller
    commits: it is the play's own transaction. `prize` False: a gift that came with the play (the
    daily streak's), not what the game gave, so it is recorded without the play and the game."""
    promo = PromoCode(
        code=await generate(uow),
        percent=percent,
        scopes=[SCOPE],
        expires_at=now + timedelta(hours=HOURS),
        max_uses=1,
        per_user=1,
        active=True,
        owner_id=play.user_id,
    )
    uow.add(promo)
    await uow.flush()
    return await uow.discounts.win(
        WonDiscount(
            user_id=play.user_id,
            promo_id=promo.id,
            play_id=play.id if prize else None,
            game_id=play.game_id if prize else None,
            percent=percent,
            won_at=now,
        )
    )


def best(found: Iterable[Active | None]) -> Active | None:
    """The biggest discount; of equal ones the one that ends first."""
    kept = sorted((d for d in found if d is not None), key=lambda d: (-d.percent, d.ends_at))
    return kept[0] if kept else None


async def won(uow: Uow, user_id: int, now: datetime, kind: str = SCOPE) -> Active | None:
    """The best discount the person won that can still be used on goods of `kind`: not expired,
    not used by a paid purchase. `now` is UTC."""
    usable = [
        Active(promo.percent, promo.code, promo.expires_at, won=True)
        for promo in await uow.discounts.won_codes(user_id, now)
        if promo.expires_at is not None and await refusal(uow, promo, user_id, kind, now) is None
    ]
    return best(usable)


async def own(uow: Uow, user_id: int, now: datetime, kind: str = SCOPE) -> Active | None:
    """The buyer's own discount on goods of `kind`: the best of the newbie's and the won ones."""
    return best([await active(uow, user_id, now, kind), await won(uow, user_id, now, kind)])
