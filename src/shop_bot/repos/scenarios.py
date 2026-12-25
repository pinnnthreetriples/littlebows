"""The newbies' scenarios and their runs (db/models/scenarios.py). Times are naive UTC."""

from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.discounts import PersonalDiscount
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.invoices import CRYPTO_METHODS, Invoice
from shop_bot.db.models.scenarios import NewbieRun, NewbieScenario
from shop_bot.db.models.shop import PromoUse
from shop_bot.repos.reels import pool_plays
from shop_bot.repos.span import Span
from shop_bot.repos.stats import PAID_AT, Money, kept

BOUGHT_WITHIN = timedelta(days=7)  # a purchase this soon after the offer counts as its result


@dataclass(frozen=True)
class RunRow:
    """What the statistics need of one run."""

    scenario_id: int
    step: int
    finished: bool
    last_play_at: datetime


@dataclass(frozen=True)
class OfferRow:
    """One newbie's offer: whether they bought anything (videos, tries, access) within
    BOUGHT_WITHIN of it, paid and not refunded, the money of it, and whether the discount was used."""

    scenario_id: int
    bought: bool
    money: Money
    used: bool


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
        """A play of any game, of any try («Барабаны» too): what tells a used account from a new
        one, so that no one collects a newcomer's gifts twice (services/web_guests.py)."""
        stmt = select(GamePlay.id).where(GamePlay.user_id == user_id).limit(1)
        return await self.session.scalar(stmt) is not None

    async def has_played_pool(self, user_id: int) -> bool:
        """A play of a pool game: such a player is no newbie of the scenarios. A spin of
        «Барабаны» before the first wheel must not take the scenario away."""
        stmt = select(GamePlay.id).where(GamePlay.user_id == user_id, pool_plays()).limit(1)
        return await self.session.scalar(stmt) is not None

    async def runs(self, span: Span) -> list[RunRow]:
        """The runs started in `span`."""
        stmt = select(
            NewbieRun.scenario_id, NewbieRun.step, NewbieRun.finished_at, NewbieRun.last_play_at
        )
        rows = await self.session.execute(
            stmt.where(*span.bounds(NewbieRun.started_at, NewbieRun.user_id))
        )
        return [RunRow(s, step, done is not None, last) for s, step, done, last in rows]

    async def offers(self, span: Span) -> list[OfferRow]:
        """The offers made to the runs started in `span`, with what came of each."""
        stmt = select(NewbieRun.scenario_id, NewbieRun.user_id, NewbieRun.offer_at).where(
            NewbieRun.offer_at.is_not(None), *span.bounds(NewbieRun.started_at, NewbieRun.user_id)
        )
        runs = (await self.session.execute(stmt)).all()
        users = [user_id for _, user_id, _ in runs]
        if not users:
            return []
        paid = await self.session.execute(
            select(Invoice.user_id, Invoice.method, Invoice.stars, Invoice.cents, PAID_AT).where(
                Invoice.user_id.in_(users), *kept()
            )
        )
        bought: dict[int, list[tuple[datetime, Money]]] = {}
        for user_id, method, stars, cents, at in paid:
            money = Money(stars=stars) if method == "stars" else Money()  # "promo": free
            money = Money(cents=cents) if method in CRYPTO_METHODS else money
            bought.setdefault(user_id, []).append((at, money))
        used = set(
            await self.session.scalars(
                select(PersonalDiscount.user_id)
                .join(PromoUse, PromoUse.promo_id == PersonalDiscount.promo_id)
                .where(PersonalDiscount.user_id.in_(users))
            )
        )
        return [
            _offer_row(s, u, at, bought.get(u, []), u in used)
            for s, u, at in runs
            if at is not None
        ]


def _offer_row(
    scenario_id: int,
    user_id: int,
    offer_at: datetime,
    paid: list[tuple[datetime, Money]],
    used: bool,
) -> OfferRow:
    after = [money for at, money in paid if offer_at <= at <= offer_at + BOUGHT_WITHIN]
    return OfferRow(scenario_id, bool(after), sum(after, Money()), used)
