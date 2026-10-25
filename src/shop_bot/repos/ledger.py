from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from shop_bot.db.models.shop import BalanceOp, TopUp, User


@dataclass(frozen=True)
class LedgerRow:
    op: BalanceOp
    topup_method: str | None  # how the linked top-up was paid
    admin_username: str | None  # of the admin who made a manual change, if they ever pressed /start


class LedgerRepo:
    """Reads of the balance journal; the rows are written by UserRepo.add_balance only."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def page(self, user_id: int, limit: int, offset: int) -> list[LedgerRow]:
        admin = aliased(User)
        stmt = (
            select(BalanceOp, TopUp.method, admin.username)
            .outerjoin(TopUp, TopUp.id == BalanceOp.topup_id)
            .outerjoin(admin, admin.id == BalanceOp.admin_id)
            .where(BalanceOp.user_id == user_id)
            .order_by(BalanceOp.id.desc())
            .limit(limit)
            .offset(offset)
        )
        return [LedgerRow(*row) for row in (await self.session.execute(stmt)).all()]

    async def count(self, user_id: int) -> int:
        stmt = select(func.count()).where(BalanceOp.user_id == user_id)
        return int(await self.session.scalar(stmt) or 0)

    async def total(self, user_id: int) -> int:
        """Sum of all movements: equals the user's balance when the journal is complete."""
        stmt = select(func.coalesce(func.sum(BalanceOp.delta_cents), 0))
        return int(await self.session.scalar(stmt.where(BalanceOp.user_id == user_id)) or 0)
