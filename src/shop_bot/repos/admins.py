from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.admins import Admin


class AdminRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def ids(self) -> list[int]:
        return list(
            (
                await self.session.scalars(
                    select(Admin.user_id).order_by(Admin.created_at, Admin.user_id)
                )
            ).all()
        )

    async def has(self, user_id: int) -> bool:
        return await self.session.get(Admin, user_id) is not None

    async def add(self, user_id: int, added_by: int) -> None:
        self.session.add(Admin(user_id=user_id, added_by=added_by))
        await self.session.flush()

    async def remove(self, user_id: int) -> bool:
        result = await self.session.execute(delete(Admin).where(Admin.user_id == user_id))
        return bool(getattr(result, "rowcount", 0))
