"""The jackpot's one row and its wins (db/models/jackpot.py). Times are naive UTC."""

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.jackpot import ROW, Jackpot, JackpotHit
from shop_bot.repos.span import Span


class JackpotRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def row(self) -> Jackpot:
        """The state, made empty at the first call. The caller holds the plays' lock."""
        found = await self.session.get(Jackpot, ROW)
        if found is None:
            found = Jackpot(id=ROW, pool=0, reserve=0, seeded=0)
            self.session.add(found)
            await self.session.flush()
        return found

    async def numbers(self) -> tuple[int, int, int]:
        """(pool, reserve, seeded) as they are; zeros before the first start. Writes nothing."""
        found = await self.session.get(Jackpot, ROW)
        return (found.pool, found.reserve, found.seeded) if found is not None else (0, 0, 0)

    async def pool(self) -> int:
        """What the next winner takes; 0 before the first start."""
        return int(await self.session.scalar(select(Jackpot.pool).where(Jackpot.id == ROW)) or 0)

    async def add_hit(self, user_id: int, play_id: int, amount: int) -> JackpotHit:
        hit = JackpotHit(user_id=user_id, play_id=play_id, amount=amount)
        self.session.add(hit)
        await self.session.flush()
        return hit

    async def hits(self, span: Span) -> tuple[int, int]:
        """The wins in the span: how many, and their stars."""
        stmt = select(func.count(), func.coalesce(func.sum(JackpotHit.amount), 0)).where(
            *span.bounds(JackpotHit.created_at)
        )
        count, stars = (await self.session.execute(stmt)).one()
        return int(count), int(stars)
