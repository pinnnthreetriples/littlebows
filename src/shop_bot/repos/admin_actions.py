from datetime import datetime

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.admin_actions import AdminAction
from shop_bot.db.models.shop import User
from shop_bot.repos.list_rows import Who


class AdminActionRepo:
    """The journal's rows are added by services/admin_journal.py only."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def count(self) -> int:
        return int(await self.session.scalar(select(func.count()).select_from(AdminAction)) or 0)

    async def latest(self, limit: int, offset: int = 0) -> list[tuple[AdminAction, Who]]:
        """The newest first, each with its admin (no names when they never started the bot)."""
        rows = await self.session.execute(
            select(AdminAction, User.username, User.first_name)
            .outerjoin(User, User.id == AdminAction.admin_id)
            .order_by(AdminAction.id.desc())
            .limit(limit)
            .offset(offset)
        )
        return [(row, Who(row.admin_id, nick, name)) for row, nick, name in rows.all()]

    async def forget_before(self, moment: datetime) -> None:
        await self.session.execute(delete(AdminAction).where(AdminAction.at < moment))
