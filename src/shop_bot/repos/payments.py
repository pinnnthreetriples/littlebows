from datetime import datetime

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import TopUp

PROVIDER_METHODS = ("cryptobot",)  # old "crypto" rows are history, never polled
# "abandoned" is a cancelled invoice the provider may still accept money for: it stays polled.
POLLED = ("pending", "abandoned")


class TopUpRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def add(self, topup: TopUp) -> TopUp:
        self.session.add(topup)
        await self.session.flush()
        return topup

    async def get(self, topup_id: int) -> TopUp | None:
        return await self.session.get(TopUp, topup_id)

    async def open_for(self, user_id: int, since: datetime) -> list[TopUp]:
        """The user's unpaid invoices created after `since`, newest first."""
        stmt = (
            select(TopUp)
            .where(TopUp.user_id == user_id, TopUp.status == "pending", TopUp.created_at >= since)
            .order_by(TopUp.id.desc())
        )
        return list((await self.session.scalars(stmt)).all())

    async def pending_crypto(self) -> list[TopUp]:
        stmt = select(TopUp).where(
            TopUp.method.in_(PROVIDER_METHODS),
            TopUp.status.in_(POLLED),
            TopUp.external_id.is_not(None),
        )
        return list((await self.session.scalars(stmt)).all())

    async def expire(self, topup_id: int) -> None:
        """Only an unpaid invoice expires: a payment credited meanwhile must stay paid."""
        stmt = update(TopUp).where(TopUp.id == topup_id, TopUp.status.in_(POLLED))
        await self.session.execute(stmt.values(status="expired"))

    async def release(self, topup_id: int, status: str) -> None:
        """The buyer cancelled a pending invoice; a payment credited meanwhile stays paid."""
        stmt = update(TopUp).where(TopUp.id == topup_id, TopUp.status == "pending")
        await self.session.execute(stmt.values(status=status))
