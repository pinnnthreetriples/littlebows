"""The newbies' scenarios and their runs (db/models/scenarios.py). Times are naive UTC."""

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.scenarios import NewbieRun, NewbieScenario
from shop_bot.repos.span import Span


@dataclass(frozen=True)
class RunRow:
    """What the statistics need of one run."""

    scenario_id: int
    step: int
    finished: bool
    last_play_at: datetime


class ScenarioRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def scenarios(self, only_enabled: bool = False) -> list[NewbieScenario]:
        stmt = select(NewbieScenario).order_by(NewbieScenario.id)
        if only_enabled:
            stmt = stmt.where(NewbieScenario.enabled.is_(True))
        return list(await self.session.scalars(stmt))

    async def scenario(self, scenario_id: int) -> NewbieScenario | None:
        return await self.session.get(NewbieScenario, scenario_id)

    async def add_scenario(self, title: str, steps: list[str], enabled: bool) -> NewbieScenario:
        scenario = NewbieScenario(title=title, steps=steps, enabled=enabled)
        self.session.add(scenario)
        await self.session.flush()
        return scenario

    async def delete_scenario(self, scenario_id: int) -> None:
        await self.session.execute(delete(NewbieScenario).where(NewbieScenario.id == scenario_id))

    async def has_runs(self, scenario_id: int) -> bool:
        stmt = select(NewbieRun.id).where(NewbieRun.scenario_id == scenario_id).limit(1)
        return await self.session.scalar(stmt) is not None

    async def totals(self) -> dict[int, tuple[int, int]]:
        """Each scenario's runs of all time: scenario id -> (started, finished with the video)."""
        stmt = select(
            NewbieRun.scenario_id, func.count(), func.count(NewbieRun.finished_at)
        ).group_by(NewbieRun.scenario_id)
        return {s: (started, done) for s, started, done in await self.session.execute(stmt)}

    async def run_of(self, user_id: int) -> NewbieRun | None:
        stmt = select(NewbieRun).where(NewbieRun.user_id == user_id)
        return await self.session.scalar(stmt.execution_options(populate_existing=True))

    async def start(self, user_id: int, scenario_id: int, now: datetime) -> NewbieRun:
        run = NewbieRun(
            user_id=user_id, scenario_id=scenario_id, step=0, started_at=now, last_play_at=now
        )
        self.session.add(run)
        await self.session.flush()
        return run

    async def has_played(self, user_id: int) -> bool:
        """A play of any game, of any try: such a player is no newbie."""
        stmt = select(GamePlay.id).where(GamePlay.user_id == user_id).limit(1)
        return await self.session.scalar(stmt) is not None

    async def runs(self, span: Span) -> list[RunRow]:
        """The runs started in `span`."""
        stmt = select(
            NewbieRun.scenario_id, NewbieRun.step, NewbieRun.finished_at, NewbieRun.last_play_at
        )
        rows = await self.session.execute(stmt.where(*span.bounds(NewbieRun.started_at)))
        return [RunRow(s, step, done is not None, last) for s, step, done, last in rows]
