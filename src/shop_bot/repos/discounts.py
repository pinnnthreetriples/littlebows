"""The personal discounts (db/models/discounts.py). Times are naive UTC."""

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.discounts import PersonalDiscount
from shop_bot.db.models.shop import PromoCode


class DiscountRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def of(self, user_id: int) -> PersonalDiscount | None:
        stmt = select(PersonalDiscount).where(PersonalDiscount.user_id == user_id)
        return await self.session.scalar(stmt)

    async def with_promo(self, user_id: int) -> tuple[PersonalDiscount, PromoCode] | None:
        """The person's discount with its promo code; None when they have none (or the code was
        deleted)."""
        stmt = (
            select(PersonalDiscount, PromoCode)
            .join(PromoCode, PromoCode.id == PersonalDiscount.promo_id)
            .where(PersonalDiscount.user_id == user_id)
        )
        found = (await self.session.execute(stmt)).first()
        return (found[0], found[1]) if found is not None else None

    async def owns_a_code(self, user_id: int) -> bool:
        """A personal promo code of any origin: an automatic notification's gives one too."""
        stmt = select(PromoCode.id).where(PromoCode.owner_id == user_id).limit(1)
        return await self.session.scalar(stmt) is not None

    async def add(
        self, user_id: int, promo_id: int, reason: str, now: datetime
    ) -> PersonalDiscount | None:
        """The person's discount; None when they already have one (a parallel grant won: the
        unique `user_id` decides, not a check made earlier)."""
        stmt = (
            insert(PersonalDiscount)
            .values(user_id=user_id, promo_id=promo_id, reason=reason, granted_at=now)
            .on_conflict_do_nothing(index_elements=[PersonalDiscount.user_id])
        )
        result = await self.session.execute(stmt)
        if getattr(result, "rowcount", 0) != 1:
            return None
        return await self.of(user_id)
