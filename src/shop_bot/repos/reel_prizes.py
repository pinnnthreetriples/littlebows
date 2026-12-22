"""The prizes of «Барабаны» as its editor reads and writes them (services/games/reels/editor.py).
The spin reads them through ReelRepo (reels.py), which changes nothing."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.reels import ReelPrize


class ReelPrizeRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get(self, prize_id: int) -> ReelPrize | None:
        return await self.session.get(ReelPrize, prize_id)

    async def all(self) -> list[ReelPrize]:
        return list(await self.session.scalars(select(ReelPrize).order_by(ReelPrize.id)))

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
