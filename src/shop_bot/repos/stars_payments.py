from collections.abc import Iterable
from datetime import UTC, datetime

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import StarsPayment


class StarsPaymentRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def add(self, payment: StarsPayment) -> StarsPayment:
        self.session.add(payment)
        await self.session.flush()
        return payment

    async def get(self, payment_id: int) -> StarsPayment | None:
        return await self.session.get(StarsPayment, payment_id)

    async def by_charge(self, charge_id: str) -> StarsPayment | None:
        stmt = select(StarsPayment).where(StarsPayment.charge_id == charge_id)
        return await self.session.scalar(stmt)

    async def statuses(self, charge_ids: Iterable[str]) -> dict[str, str]:
        """charge id -> status of those of the payments that are saved."""
        stmt = select(StarsPayment.charge_id, StarsPayment.status)
        rows = await self.session.execute(stmt.where(StarsPayment.charge_id.in_(charge_ids)))
        return {row[0]: row[1] for row in rows.all()}

    async def unsettled(self) -> list[tuple[int, datetime]]:
        """(id, received_at) of the payments still waiting for their credit, oldest first."""
        stmt = select(StarsPayment.id, StarsPayment.received_at).where(StarsPayment.status == "new")
        rows = (await self.session.execute(stmt.order_by(StarsPayment.id))).all()
        return [(row[0], row[1]) for row in rows]

    async def taken_since(self, since: datetime) -> int:
        """The stars received from `since` on and not taken back."""
        stmt = select(func.coalesce(func.sum(StarsPayment.total_amount), 0)).where(
            StarsPayment.received_at >= since,
            StarsPayment.currency == "XTR",
            StarsPayment.status != "refunded",
        )
        return int(await self.session.scalar(stmt) or 0)

    async def claim(self, payment_id: int) -> bool:
        """new -> credited in one statement: True for exactly one caller, in any process."""
        stmt = update(StarsPayment).where(
            StarsPayment.id == payment_id, StarsPayment.status == "new"
        )
        result = await self.session.execute(stmt.values(status="credited"))
        return bool(getattr(result, "rowcount", 0) == 1)

    async def mark_refunded(self, payment_id: int, status: str) -> bool:
        """status -> refunded in one statement: a redelivered refund finds nothing to do."""
        stmt = update(StarsPayment).where(
            StarsPayment.id == payment_id, StarsPayment.status == status
        )
        result = await self.session.execute(
            stmt.values(status="refunded", refunded_at=datetime.now(UTC).replace(tzinfo=None))
        )
        return bool(getattr(result, "rowcount", 0) == 1)
