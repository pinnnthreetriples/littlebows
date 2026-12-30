from datetime import UTC, datetime

from sqlalchemy import delete, exists, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.discounts import WonDiscount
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

    async def _dedupe_won(self, user_id: int, now: datetime) -> None:
        """Keeps at most one active usable won coupon for `user_id` (highest percent, then longest
        remaining lifetime), deactivating all weaker or duplicate ones."""
        used_by_me = exists().where(PromoUse.promo_id == PromoCode.id, PromoUse.user_id == user_id)
        stmt = (
            select(PromoCode)
            .join(WonDiscount, WonDiscount.promo_id == PromoCode.id)
            .where(
                WonDiscount.user_id == user_id,
                PromoCode.active.is_(True),
                or_(PromoCode.expires_at.is_(None), PromoCode.expires_at > now),
                or_(PromoCode.max_uses.is_(None), PromoCode.uses < PromoCode.max_uses),
                or_(PromoCode.per_user.is_(None), ~used_by_me),
            )
        )
        usable = list((await self.session.scalars(stmt)).all())
        if len(usable) <= 1:
            return
        keep = max(usable, key=lambda p: (p.percent, p.expires_at or datetime.max, p.id))
        for promo in usable:
            if promo.id != keep.id:
                await self.deactivate(promo, now)

    async def release(self, invoice_id: int, now: datetime | None = None) -> None:
        """Gives back the use of a purchase that was refunded before the goods were given.
        If the released code is a won coupon, deduplicates active won coupons for that user so a
        refund never leaves two usable won coupons active at once."""
        row = (
            await self.session.execute(
                select(PromoUse.promo_id, PromoUse.user_id).where(PromoUse.invoice_id == invoice_id)
            )
        ).first()
        if row is None:
            return
        promo_id, user_id = row
        await self.session.execute(delete(PromoUse).where(PromoUse.invoice_id == invoice_id))
        stmt = update(PromoCode).where(PromoCode.id == promo_id, PromoCode.uses > 0)
        await self.session.execute(
            stmt.values(uses=PromoCode.uses - 1).execution_options(synchronize_session=False)
        )
        is_won = await self.session.scalar(
            select(WonDiscount.id).where(WonDiscount.promo_id == promo_id)
        )
        if is_won is not None:
            when = now if now is not None else datetime.now(UTC).replace(tzinfo=None)
            await self._dedupe_won(user_id, when)

    async def deactivate(self, promo: PromoCode, now: datetime) -> None:
        """Ends a personal promo code immediately (e.g. superseded by a stronger won coupon)."""
        promo.active = False
        promo.expires_at = now
        await self.session.flush()

    async def remove(self, promo: PromoCode) -> None:
        await self.session.execute(delete(PromoUse).where(PromoUse.promo_id == promo.id))
        await self.session.delete(promo)
        await self.session.flush()
