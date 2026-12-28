"""The spins of «Барабаны» (db/models/reels.py), and what tells its plays from those
of the games that share the common pool."""

from datetime import datetime

from sqlalchemy import ColumnElement, and_, case, func, or_, select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import Game, GamePlay
from shop_bot.db.models.reels import KIND, ReelConfig, ReelRefusal, ReelSpin
from shop_bot.db.models.sale import SaleChest
from shop_bot.db.models.shop import User
from shop_bot.repos.list_rows import SpinRow, Who
from shop_bot.repos.sale import DONE
from shop_bot.repos.span import others


def pool_plays() -> ColumnElement[bool]:
    """Keeps the plays of the games that draw from the common pool: every one but «Барабаны»."""
    return GamePlay.game_id.not_in(select(Game.id).where(Game.kind == KIND))


class ReelRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def of_play(self, play_id: int) -> ReelSpin | None:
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
            .where(
                ReelSpin.user_id == user_id,
                ReelSpin.created_at > min(held_since, offered_since),  # not every spin he made
                or_(held, offered),
            )
            .order_by(GamePlay.id)
        )
        return list(await self.session.scalars(stmt))

    async def last_offer(self, user_id: int) -> int | None:
        """The user's latest spin after which the gears were offered (services/games/reels/gears.py)."""
        stmt = select(ReelSpin.play_id).where(
            ReelSpin.user_id == user_id, ReelSpin.offers.is_(True)
        )
        return await self.session.scalar(stmt.order_by(ReelSpin.play_id.desc()).limit(1))

    async def round_used(self, play_id: int) -> bool:
        """A spin has used the round offered after the spin `play_id`."""
        stmt = select(ReelSpin.play_id).where(ReelSpin.round_of == play_id)
        return await self.session.scalar(stmt) is not None

    async def since_offer(self, user_id: int, most: int) -> int:
        """The user's spins after the latest one that offered the gears (all of them, when none
        did), counted up to `most`: no more of them are read."""
        stmt = select(ReelSpin.offers).where(ReelSpin.user_id == user_id)
        latest = await self.session.scalars(stmt.order_by(ReelSpin.play_id.desc()).limit(most))
        offers = list(latest)
        return offers.index(True) if True in offers else len(offers)

    async def last_request(self, user_id: int) -> str | None:
        """The `request_id` of the user's latest spin."""
        stmt = (
            select(GamePlay.request_id)
            .join(ReelSpin, ReelSpin.play_id == GamePlay.id)
            .where(ReelSpin.user_id == user_id)
        )
        return await self.session.scalar(stmt.order_by(ReelSpin.play_id.desc()).limit(1))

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
            .where(
                ReelSpin.created_at >= since, ReelSpin.kind == "stars", ReelSpin.admin.is_(False)
            )
            .order_by(ReelSpin.created_at.desc(), ReelSpin.play_id.desc())
            .limit(limit)
        )
        return [(str(n), int(s), int(i), at) for n, s, i, at in await self.session.execute(stmt)]

    async def latest(
        self, before: int | None, limit: int, without: frozenset[int]
    ) -> list[SpinRow]:
        """The latest spins, the newest first; only those older than the spin `before`."""
        used = case((ReelSpin.round_of.is_not(None), ReelSpin.gears))
        stmt = (
            select(
                ReelSpin.play_id,
                ReelSpin.created_at,
                ReelSpin.user_id,
                User.username,
                User.first_name,
                ReelSpin.source,
                ReelSpin.kind,
                ReelSpin.amount,
                ReelSpin.cost,
                used,
                ReelSpin.added,
            )
            .join(User, User.id == ReelSpin.user_id)
            .where(ReelSpin.admin.is_(False), *others(ReelSpin.user_id, without))
            .order_by(ReelSpin.play_id.desc())
            .limit(limit)
        )
        if before is not None:
            stmt = stmt.where(ReelSpin.play_id < before)
        rows = (await self.session.execute(stmt)).all()
        return [SpinRow(row[0], row[1], Who(*row[2:5]), *row[5:]) for row in rows]

    async def money(self, source: str) -> tuple[int, int]:
        """(stars the tries of this `source` were bought for, with money or from the account; stars
        they won). An admin's spins are his checks of the game: they count in neither. Read from the
        index alone, but every spin of the source ever made is in the sum."""
        mine = ReelSpin.source == source, ReelSpin.admin.is_(False)
        paid = select(func.coalesce(func.sum(ReelSpin.cost + ReelSpin.returned), 0)).where(*mine)
        won = select(func.coalesce(func.sum(ReelSpin.amount), 0)).where(
            *mine, ReelSpin.kind == "stars"
        )
        return int(await self.session.scalar(paid) or 0), int(await self.session.scalar(won) or 0)

    async def give_back(self, user_id: int, stars: int) -> None:
        """`stars` the player paid for his tries went back to him: his latest bought spins cost so
        much less, and the fund of the big prizes loses it."""
        paid = select(ReelSpin).where(ReelSpin.user_id == user_id, ReelSpin.cost > 0)
        for spun in await self.session.scalars(paid.order_by(ReelSpin.play_id.desc())):
            if stars <= 0:
                break
            back = min(spun.cost, stars)
            spun.cost -= back
            stars -= back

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

        stmt = select(
            total("stars", week_from), total("videos", week_from), total("tries", day_from)
        ).where(
            ReelSpin.user_id == user_id,
            ReelSpin.created_at >= min(week_from, day_from),
            ReelSpin.source.in_(sources),
        )
        stars, videos, tries = (await self.session.execute(stmt)).one()
        return int(stars), int(videos), int(tries)
