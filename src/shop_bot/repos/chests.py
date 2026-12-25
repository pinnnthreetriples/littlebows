"""The newbie's three chests (db/models/scenarios.py `NewbieChest`). Times are naive UTC."""

from collections.abc import Collection
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.sale import SaleChest
from shop_bot.db.models.scenarios import NewbieChest
from shop_bot.repos.span import Span


@dataclass(frozen=True)
class ChestTotals:
    """The chests given in a span: how each ended (None: still waiting), the stars «open all»
    took before the prices in tries, and the tries since."""

    outcomes: dict[str | None, int]
    stars: int
    tries: int = 0

    @property
    def given(self) -> int:
        return sum(self.outcomes.values())


class ChestRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def of_play(self, play_id: int) -> NewbieChest | None:
        return await self.session.get(NewbieChest, play_id, populate_existing=True)

    async def rests_over(self, before: datetime) -> list[int]:
        """The plays whose «Забрать оба» is still offered though the chest was opened before
        `before`."""
        stmt = select(NewbieChest.play_id).where(
            NewbieChest.rest == "held", NewbieChest.settled_at < before
        )
        return list(await self.session.scalars(stmt))

    async def paid_tries(self, plays: Collection[int]) -> dict[int, int]:
        """The tries paid for the videos of these plays' chests, a win's or a «Скидка» sector's;
        a play whose chests sold nothing is not there."""
        found: dict[int, int] = {}
        for table in (NewbieChest, SaleChest):
            stmt = select(table.play_id, table.paid_tries).where(
                table.play_id.in_(plays), table.paid_tries > 0
            )
            found |= {play: tries for play, tries in (await self.session.execute(stmt)).all()}
        return found

    async def add(self, chest: NewbieChest) -> None:
        self.session.add(chest)
        await self.session.flush()

    async def totals(self, span: Span) -> ChestTotals:
        stmt = (
            select(
                NewbieChest.outcome,
                func.count(),
                func.coalesce(func.sum(NewbieChest.paid), 0),
                func.coalesce(func.sum(NewbieChest.paid_tries), 0),
            )
            .where(*span.bounds(NewbieChest.created_at, NewbieChest.user_id))
            .group_by(NewbieChest.outcome)
        )
        rows = (await self.session.execute(stmt)).all()
        return ChestTotals(
            {outcome: int(n) for outcome, n, *_ in rows},
            sum(int(stars) for *_, stars, _ in rows),
            sum(int(tries) for *_, tries in rows),
        )
