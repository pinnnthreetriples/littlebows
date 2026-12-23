"""The prizes and the spins of «Барабаны» (db/models/reels.py), and what tells its plays from those
of the games that share the common pool."""

from datetime import datetime

from sqlalchemy import ColumnElement, and_, case, func, or_, select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import Game, GamePlay
from shop_bot.db.models.reels import KIND, ReelConfig, ReelPrize, ReelRefusal, ReelSpin
from shop_bot.db.models.sale import SaleChest
from shop_bot.db.models.shop import User
from shop_bot.repos.sale import DONE


def pool_plays() -> ColumnElement[bool]:
    """Keeps the plays of the games that draw from the common pool: every one but «Барабаны»."""
    return GamePlay.game_id.not_in(select(Game.id).where(Game.kind == KIND))


class ReelRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def prizes(self) -> list[ReelPrize]:
        return list(await self.session.scalars(select(ReelPrize).order_by(ReelPrize.id)))

    async def spin(self, play_id: int) -> ReelSpin | None:
        return await self.session.get(ReelSpin, play_id)

    async def waiting(
        self, user_id: int, held_since: datetime, offered_since: datetime
    ) -> list[GamePlay]:
        """The user's spins whose prize still waits for him, the oldest first: videos held after
        `held_since` with no choice made, a discount's chests offered after `offered_since`."""
        held = and_(GamePlay.deck_sold.is_(None), GamePlay.held_at > held_since)
        offered = and_(SaleChest.state != DONE, SaleChest.created_at > offered_since)
        stmt = (
            select(GamePlay)
            .join(ReelSpin, ReelSpin.play_id == GamePlay.id)
            .outerjoin(SaleChest, SaleChest.play_id == GamePlay.id)
            .where(ReelSpin.user_id == user_id, or_(held, offered))
            .order_by(GamePlay.id)
        )
        return list(await self.session.scalars(stmt))

    async def config(self, digest: str) -> ReelConfig | None:
        return await self.session.scalar(select(ReelConfig).where(ReelConfig.digest == digest))

    async def refused(self, day: str, reason: str) -> None:
        """One more refused spin of the `day` (shop time)."""
        row = insert(ReelRefusal).values(day=day, reason=reason, count=1)
        await self.session.execute(
            row.on_conflict_do_update(
                index_elements=["day", "reason"], set_={"count": ReelRefusal.count + 1}
            )
        )

    async def star_wins_since(
        self, since: datetime, limit: int
    ) -> list[tuple[str, int, int, datetime]]:
        """(first name, stars, play id, when) of the latest spins that won stars."""
        stmt = (
            select(User.first_name, ReelSpin.amount, ReelSpin.play_id, ReelSpin.created_at)
            .join(User, User.id == ReelSpin.user_id)
            .where(ReelSpin.created_at >= since, ReelSpin.kind == "stars")
            .order_by(ReelSpin.created_at.desc(), ReelSpin.play_id.desc())
            .limit(limit)
        )
        return [(str(n), int(s), int(i), at) for n, s, i, at in await self.session.execute(stmt)]

    async def money(self) -> tuple[int, int]:
        """(stars really paid for all the spins, stars all the spins won)."""
        won = case((ReelSpin.kind == "stars", ReelSpin.amount), else_=0)
        stmt = select(func.coalesce(func.sum(ReelSpin.cost), 0), func.coalesce(func.sum(won), 0))
        paid, paid_out = (await self.session.execute(stmt)).one()
        return int(paid), int(paid_out)

    async def won(
        self,
        user_id: int,
        sources: tuple[str, ...],
        week_from: datetime,
        day_from: datetime,
    ) -> tuple[int, int, int]:
        """(stars and videos won since `week_from`, tries won since `day_from`) by the user's
        spins whose try was of one of `sources`."""

        def total(kind: str, since: datetime) -> ColumnElement[int]:
            counted = (ReelSpin.kind == kind) & (ReelSpin.created_at >= since)
            return func.coalesce(func.sum(case((counted, ReelSpin.amount), else_=0)), 0)

        stmt = (
            select(total("stars", week_from), total("videos", week_from), total("tries", day_from))
            .join(GamePlay, GamePlay.id == ReelSpin.play_id)
            .where(
                ReelSpin.user_id == user_id,
                ReelSpin.created_at >= min(week_from, day_from),
                GamePlay.source.in_(sources),
            )
        )
        stars, videos, tries = (await self.session.execute(stmt)).one()
        return int(stars), int(videos), int(tries)
