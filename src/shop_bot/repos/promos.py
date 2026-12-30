from datetime import datetime

from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import PromoCode, PromoUse, User


class PromoRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get(self, promo_id: int) -> PromoCode | None:
        return await self.session.get(PromoCode, promo_id)

    async def by_code(self, code: str) -> PromoCode | None:
        stmt = select(PromoCode).where(func.upper(PromoCode.code) == code.strip().upper())
        return await self.session.scalar(stmt)

    async def added_by_admins(self) -> list[PromoCode]:
        """The codes the admins made, newest first; personal ones from notifications are not
        listed (there is one per person)."""
        stmt = select(PromoCode).where(PromoCode.owner_id.is_(None)).order_by(PromoCode.id.desc())
        return list((await self.session.scalars(stmt)).all())

    async def used_by_count(self, promo_id: int, user_id: int) -> int:
        stmt = select(func.count()).where(
            PromoUse.promo_id == promo_id, PromoUse.user_id == user_id
        )
        return int(await self.session.scalar(stmt) or 0)

    async def uses_count(self, promo_id: int) -> int:
        stmt = select(func.count()).where(PromoUse.promo_id == promo_id)
        return int(await self.session.scalar(stmt) or 0)

    async def users_of(self, promo_id: int, limit: int, offset: int) -> list[tuple[User, datetime]]:
        """Who used the code, latest first, with the time of the purchase (UTC)."""
        stmt = (
            select(User, PromoUse.used_at)
            .join(PromoUse, PromoUse.user_id == User.id)
            .where(PromoUse.promo_id == promo_id)
            .order_by(PromoUse.id.desc())
            .limit(limit)
            .offset(offset)
        )
        return [(user, used_at) for user, used_at in (await self.session.execute(stmt)).all()]

    async def issue(
        self, owner_id: int, code: str, percent: int, scopes: list[str], ends: datetime
    ) -> PromoCode:
        """A personal code: only `owner_id` can use it, once, until `ends` (UTC)."""
        promo = PromoCode(
            code=code,
            percent=percent,
            scopes=scopes,
            expires_at=ends,
            max_uses=1,
            per_user=1,
            active=True,
            owner_id=owner_id,
        )
        self.session.add(promo)
        await self.session.flush()
        return promo

    async def consume(self, promo_id: int, user_id: int, invoice_id: int, now: datetime) -> bool:
        """Counts one paid purchase, if the limits still allow it: True for as many callers as
        the limits let through, however many run at once.

        The check and the count are one UPDATE, so two purchases paid at the same moment cannot
        both take the last use; the person's own limit is looked up inside the same statement.
        The caller commits."""
        mine = (
            select(func.count())
            .where(PromoUse.promo_id == PromoCode.id, PromoUse.user_id == user_id)
            .correlate(PromoCode)
            .scalar_subquery()
        )
        stmt = (
            update(PromoCode)
            .where(
                PromoCode.id == promo_id,
                or_(PromoCode.max_uses.is_(None), PromoCode.uses < PromoCode.max_uses),
                or_(PromoCode.per_user.is_(None), mine < PromoCode.per_user),
            )
            .values(uses=PromoCode.uses + 1)
            .execution_options(synchronize_session=False)
        )
        result = await self.session.execute(stmt)
        if getattr(result, "rowcount", 0) != 1:
            return False
        self.session.add(
            PromoUse(promo_id=promo_id, user_id=user_id, invoice_id=invoice_id, used_at=now)
        )
        await self.session.flush()
        return True

    async def release(self, invoice_id: int) -> None:
        """Gives back the use of a purchase that was refunded before the goods were given."""
        found = await self.session.scalar(
            select(PromoUse.promo_id).where(PromoUse.invoice_id == invoice_id)
        )
        if found is None:
            return
        await self.session.execute(delete(PromoUse).where(PromoUse.invoice_id == invoice_id))
        stmt = update(PromoCode).where(PromoCode.id == found, PromoCode.uses > 0)
        await self.session.execute(
            stmt.values(uses=PromoCode.uses - 1).execution_options(synchronize_session=False)
        )

    async def deactivate(self, promo: PromoCode, now: datetime) -> None:
        """Ends a personal promo code immediately (e.g. superseded by a stronger won coupon)."""
        promo.active = False
        promo.expires_at = now
        await self.session.flush()

    async def remove(self, promo: PromoCode) -> None:
        await self.session.execute(delete(PromoUse).where(PromoUse.promo_id == promo.id))
        await self.session.delete(promo)
        await self.session.flush()
