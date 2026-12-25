"""The players' withdrawals as lists: who waits for the stars, who is to be told, who may ask."""

from datetime import datetime

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.room import Payout
from shop_bot.db.models.shop import User


class PayoutListRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def untold(self, since: datetime) -> list[int]:
        """The payouts sent or returned since `since` whose player may not know it yet, oldest
        first."""
        stmt = select(Payout.id).where(
            Payout.status.in_(("sent", "rejected")),
            Payout.notified_at.is_(None),
            Payout.sent_at >= since,
        )
        return list(await self.session.scalars(stmt.order_by(Payout.id)))

    async def page(self, status: str, limit: int, offset: int = 0) -> list[tuple[Payout, User]]:
        """The payouts in `status`, newest first, with their players."""
        stmt = (
            select(Payout, User)
            .join(User, User.id == Payout.user_id)
            .where(Payout.status == status)
            .order_by(Payout.id.desc())
            .offset(offset)
            .limit(limit)
        )
        return [(payout, user) for payout, user in (await self.session.execute(stmt)).all()]

    async def count(self, status: str) -> int:
        stmt = select(func.count()).select_from(Payout).where(Payout.status == status)
        return int(await self.session.scalar(stmt) or 0)

    async def pending(self, user_id: int) -> int:
        """The stars this player asked for that are neither sent nor returned yet."""
        stmt = select(func.coalesce(func.sum(Payout.amount), 0)).where(
            Payout.status == "new", Payout.user_id == user_id
        )
        return int(await self.session.scalar(stmt) or 0)

    async def hold(self, user_id: int, now: datetime) -> int:
        """Stops the player's payouts that wait: `WalletRepo.claim_payout` no longer takes them. Returns how
        many it stopped; one stopped before keeps its time."""
        result = await self.session.execute(
            update(Payout)
            .where(Payout.user_id == user_id, Payout.status == "new", Payout.held_at.is_(None))
            .values(held_at=now)
            .execution_options(synchronize_session=False)
        )
        return int(getattr(result, "rowcount", 0))

    async def sent_total(self, user_id: int) -> int:
        """The stars sent to this player in all."""
        stmt = select(func.coalesce(func.sum(Payout.amount), 0)).where(
            Payout.status == "sent", Payout.user_id == user_id
        )
        return int(await self.session.scalar(stmt) or 0)

    async def waiting(self) -> int:
        return await self.count("new")

    async def ready(
        self, started_before: datetime, least: int, limit: int
    ) -> list[tuple[int, str | None]]:
        """Players whose window began before `started_before` (so its days are over), who have at
        least `least` stars to take out and were not told yet: (user id, language), not
        blocked, not banned."""
        stmt = (
            select(User.id, User.lang)
            .where(
                User.withdraw_started_at <= started_before,
                User.game_stars_out >= least,
                User.withdraw_notified.is_(False),
                User.blocked.is_(False),
                User.banned.is_(False),
            )
            .order_by(User.id)
            .limit(limit)
        )
        return [(row.id, row.lang) for row in (await self.session.execute(stmt)).all()]

    async def mark_notified(self, user_id: int, started_before: datetime) -> None:
        """The player was told of the window that began before `started_before` (as `ready`
        found it); one that began meanwhile keeps its own message."""
        await self.session.execute(
            update(User)
            .where(User.id == user_id, User.withdraw_started_at <= started_before)
            .values(withdraw_notified=True)
        )
