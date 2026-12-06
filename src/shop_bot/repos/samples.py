"""The preview videos (db/models/samples.py), in the owner's order."""

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.samples import Sample


class SampleRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def all(self, *, visible_only: bool = False) -> list[Sample]:
        query = select(Sample).order_by(Sample.position, Sample.id)
        if visible_only:
            query = query.where(Sample.visible.is_(True))
        return list((await self.session.scalars(query)).all())

    async def get(self, sample_id: int) -> Sample | None:
        return await self.session.get(Sample, sample_id)

    async def any_visible(self) -> bool:
        found = await self.session.scalar(select(Sample.id).where(Sample.visible.is_(True)))
        return found is not None

    async def count(self) -> int:
        return await self.session.scalar(select(func.count(Sample.id))) or 0

    async def next_position(self) -> int:
        top = await self.session.scalar(select(func.max(Sample.position)))
        return (top or 0) + 1

    async def add(self, sample: Sample) -> Sample:
        self.session.add(sample)
        await self.session.flush()
        return sample

    async def delete(self, sample: Sample) -> None:
        await self.session.delete(sample)
        await self.session.flush()
