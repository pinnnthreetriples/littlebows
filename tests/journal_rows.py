"""What the admins' journal holds, for the tests of the panel and of the Mini App."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.admin_actions import AdminAction

Row = tuple[int, str, str, str, str]


async def journal(maker: async_sessionmaker) -> list[Row]:
    """(admin, action, target, before, after) of every row, the oldest first."""
    async with maker() as session:
        rows = await session.scalars(select(AdminAction).order_by(AdminAction.id))
        return [(r.admin_id, r.action, r.target, r.before, r.after) for r in rows]
