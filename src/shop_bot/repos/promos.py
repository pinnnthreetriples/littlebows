from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import Order, PromoCode
from shop_bot.repos.orders import PAID_STATUSES


class PromoRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def by_code(self, code: str) -> PromoCode | None:
        stmt = select(PromoCode).where(func.upper(PromoCode.code) == code.strip().upper())
        return await self.session.scalar(stmt)

    async def used_by(self, code: str, user_id: int) -> bool:
        stmt = select(func.count()).where(
            Order.user_id == user_id,
            func.upper(Order.promo_code) == code.upper(),
            Order.status.in_(PAID_STATUSES),
        )
        return bool(await self.session.scalar(stmt))
