from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import User


class UserRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get(self, user_id: int) -> User | None:
        return await self.session.get(User, user_id)

    async def touch(
        self, user_id: int, username: str | None, first_name: str, source: str | None
    ) -> tuple[User, bool]:
        user = await self.session.get(User, user_id)
        if user is None:
            user = User(id=user_id, username=username, first_name=first_name, source=source)
            self.session.add(user)
            await self.session.flush()
            return user, True
        user.username = username
        user.first_name = first_name
        user.blocked = False
        return user, False

    async def find(self, query: str) -> User | None:
        query = query.strip().removeprefix("@")
        if query.isdigit():
            return await self.session.get(User, int(query))
        stmt = select(User).where(func.lower(User.username) == query.lower())
        return await self.session.scalar(stmt)

    async def newest(self, limit: int, offset: int) -> list[User]:
        stmt = select(User).order_by(User.created_at.desc(), User.id.desc())
        return list((await self.session.scalars(stmt.limit(limit).offset(offset))).all())

    async def audience(self) -> list[int]:
        stmt = select(User.id).where(User.blocked.is_(False))
        return list((await self.session.scalars(stmt)).all())

    async def audience_langs(self) -> list[tuple[int, str | None]]:
        """Who a broadcast reaches, with the language each one chose (None: not chosen)."""
        stmt = select(User.id, User.lang).where(User.blocked.is_(False))
        return [(row.id, row.lang) for row in (await self.session.execute(stmt)).all()]

    async def mark_blocked(self, user_ids: list[int]) -> None:
        if user_ids:
            await self.session.execute(
                update(User).where(User.id.in_(user_ids)).values(blocked=True)
            )
