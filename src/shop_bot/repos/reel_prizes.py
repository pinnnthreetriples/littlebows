"""The prizes of «Барабаны»: the spin reads them, its editor changes them (services/games/reels/).

They are read anew each time: an edit takes the writer's lock and then judges what is there now,
though the session may have shown the same rows a moment before (reels/terms.py `hold`)."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.reels import ReelPrize


class ReelPrizeRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get(self, prize_id: int) -> ReelPrize | None:
        return await self.session.get(ReelPrize, prize_id, populate_existing=True)

    async def all(self) -> list[ReelPrize]:
        stmt = select(ReelPrize).order_by(ReelPrize.id).execution_options(populate_existing=True)
        return list(await self.session.scalars(stmt))

    async def add(self, prize: ReelPrize) -> ReelPrize:
        self.session.add(prize)
        await self.session.flush()
        return prize

    async def update(self, prize: ReelPrize, **values: object) -> None:
        for field, value in values.items():
            setattr(prize, field, value)
        await self.session.flush()

    async def delete(self, prize: ReelPrize) -> None:
        await self.session.delete(prize)
        await self.session.flush()
