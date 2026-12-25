from datetime import datetime

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.admin_alerts import AdminAlert


class AdminAlertRepo:
    """The messages the admins do not have yet; the rules are in services/admin_alerts.py."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def add(self, alert: AdminAlert) -> AdminAlert:
        self.session.add(alert)
        await self.session.flush()
        return alert

    async def get(self, alert_id: int) -> AdminAlert | None:
        return await self.session.get(AdminAlert, alert_id)

    async def due(self, now: datetime, limit: int) -> list[int]:
        """The ids of those to send now, the oldest first; one that failed stands behind those
        not tried since, so it holds nobody."""
        stmt = select(AdminAlert.id).where(AdminAlert.next_at <= now)
        stmt = stmt.order_by(AdminAlert.next_at, AdminAlert.id)
        return list(await self.session.scalars(stmt.limit(limit)))

    async def claim(self, alert_id: int, now: datetime, until: datetime) -> bool:
        """Takes a due alert until `until` in one statement: True for exactly one caller."""
        stmt = update(AdminAlert).where(AdminAlert.id == alert_id, AdminAlert.next_at <= now)
        result = await self.session.execute(stmt.values(next_at=until))
        return getattr(result, "rowcount", 0) == 1

    async def put_off(self, alert_id: int, until: datetime) -> None:
        stmt = update(AdminAlert).where(AdminAlert.id == alert_id)
        await self.session.execute(stmt.values(next_at=until))

    async def put_off_all(self, until: datetime) -> None:
        """None is sent before `until`; one that waits longer keeps its time."""
        stmt = update(AdminAlert).where(AdminAlert.next_at < until)
        await self.session.execute(stmt.values(next_at=until))

    async def remove(self, alert_id: int) -> None:
        await self.session.execute(delete(AdminAlert).where(AdminAlert.id == alert_id))
