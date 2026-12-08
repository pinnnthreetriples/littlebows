"""The personal discount: 50% off the next purchase of regular videos (any count in one invoice),
for 24 hours from the moment it is given. Not for premium videos, full access or tries.

One per person for the account's whole life (db/models/discounts.py): `grant` gives it only to
someone who never had one, whatever gave it, and never restarts the timer. Its money side is an
ordinary personal promo code (services/promo.py), so everything promo codes do holds for it: the
invoice freezes the price, only a paid invoice uses it up (`promo.consume`), an unpaid one closes
when another opens (checkout.py), a refund gives it back. The buyer never types it: the payment
screen of regular videos applies it by itself while it is active (payables.discount_for).

The old automatic notification «Скидка новичкам» issues personal codes too; a person gets one of
the two, never both: `grant` refuses anyone who owns a personal code, and the notifications skip
anyone who has a personal discount (repos/notices.py `due_users`, notices/delivery.py)."""

from dataclasses import dataclass
from datetime import datetime, timedelta

from shop_bot.db.models.discounts import PersonalDiscount
from shop_bot.db.models.shop import PromoCode
from shop_bot.repos.uow import Uow
from shop_bot.services.promo import generate, refusal

PERCENT = 50
HOURS = 24
SCOPE = "video"  # services/videos.py KIND: regular videos only
SCENARIO = "scenario"  # the reason: the offer after the newbie's scenario


@dataclass(frozen=True)
class Active:
    percent: int
    code: str
    ends_at: datetime  # UTC
    won: bool = False  # a discount won in a game (services/game_discount.py), not the newbie's


async def grant(uow: Uow, user_id: int, now: datetime, reason: str) -> PersonalDiscount | None:
    """Gives `user_id` their discount, ending HOURS after `now` (UTC); None when they have had a
    discount or a personal promo code before. The caller commits."""
    if await uow.discounts.of(user_id) is not None or await uow.discounts.owns_a_code(user_id):
        return None
    promo = PromoCode(
        code=await generate(uow),
        percent=PERCENT,
        scopes=[SCOPE],
        expires_at=now + timedelta(hours=HOURS),
        max_uses=1,
        per_user=1,
        active=True,
        owner_id=user_id,
    )
    uow.add(promo)
    await uow.flush()
    given = await uow.discounts.add(user_id, promo.id, reason, now)
    if given is None:
        await uow.promos.remove(promo)
    return given


async def active(uow: Uow, user_id: int, now: datetime, kind: str = SCOPE) -> Active | None:
    """The person's discount on goods of `kind` while it can still be used: given, not expired,
    not used by a paid purchase. `now` is UTC."""
    found = await uow.discounts.with_promo(user_id)
    if found is None:
        return None
    promo = found[1]
    if promo.expires_at is None or await refusal(uow, promo, user_id, kind, now) is not None:
        return None
    return Active(promo.percent, promo.code, promo.expires_at)
