from datetime import datetime

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import TopUp

PROVIDER_METHODS = ("cryptobot",)  # old "crypto" rows are history, never polled
# A cancelled or abandoned invoice may still receive money (a payment on its way, a delete that
# failed): it stays polled until the usual grace ends, and "expired" is its terminal status too.
POLLED = ("pending", "abandoned", "cancelled")
# What counts against the open-invoice limit: abandoned rows are still payable at the provider.
OPEN = ("pending", "abandoned")


class TopUpRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def add(self, topup: TopUp) -> TopUp:
        self.session.add(topup)
        await self.session.flush()
        return topup

    async def get(self, topup_id: int) -> TopUp | None:
        return await self.session.get(TopUp, topup_id)

    async def by_charge(self, charge_id: str) -> TopUp | None:
        """The top-up a stars payment was credited by, if any."""
        return await self.session.scalar(select(TopUp).where(TopUp.stars_charge_id == charge_id))

    async def open_for(self, user_id: int, since: datetime) -> list[TopUp]:
        """The user's unpaid invoices created after `since`, newest first."""
        stmt = (
            select(TopUp)
            .where(TopUp.user_id == user_id, TopUp.status.in_(OPEN), TopUp.created_at >= since)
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
        """The buyer cancelled an unpaid invoice; a payment credited meanwhile stays paid."""
        stmt = update(TopUp).where(TopUp.id == topup_id, TopUp.status.in_(OPEN))
        await self.session.execute(stmt.values(status=status))

    async def claim(self, topup_id: int, allowed: tuple[str, ...], **values: object) -> bool:
        """Moves the row out of an `allowed` status in one statement: True for exactly one caller."""
        stmt = update(TopUp).where(TopUp.id == topup_id, TopUp.status.in_(allowed))
        result = await self.session.execute(stmt.values(**values))
        return bool(getattr(result, "rowcount", 0) == 1)
