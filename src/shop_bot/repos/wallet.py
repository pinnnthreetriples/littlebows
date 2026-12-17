from datetime import datetime

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.room import RoomSector, RoomSpin, StarMove
from shop_bot.db.models.shop import User


class WalletRepo:
    """The player's keys and stars of the secret room. Every change of the star balance goes
    through `change`, which writes its ledger row in the same transaction."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def _reload(self, user_id: int) -> None:
        user = await self.session.get(User, user_id)
        if user is not None:
            await self.session.refresh(user)  # the row changed behind the loaded object's back

    async def change(
        self, user_id: int, amount: int, kind: str, ref: int | None = None
    ) -> StarMove | None:
        """Adds `amount` stars (negative: takes them) and writes the ledger row, which is
        returned. A conditional statement, so parallel spends never go below zero: None, and
        nothing is written, when the balance is too small."""
        stmt = update(User).where(User.id == user_id)
        if amount < 0:
            stmt = stmt.where(User.game_stars >= -amount)
        result = await self.session.execute(
            stmt.values(game_stars=User.game_stars + amount).execution_options(
                synchronize_session=False
            )
        )
        if getattr(result, "rowcount", 0) != 1:
            return None
        move = StarMove(user_id=user_id, amount=amount, kind=kind, ref=ref)
        self.session.add(move)
        await self.session.flush()
        await self._reload(user_id)
        return move

    async def add_keys(self, user_id: int, count: int) -> None:
        await self.session.execute(
            update(User)
            .where(User.id == user_id)
            .values(game_keys=User.game_keys + count)
            .execution_options(synchronize_session=False)
        )
        await self._reload(user_id)

    async def take_key(self, user_id: int) -> bool:
        result = await self.session.execute(
            update(User)
            .where(User.id == user_id, User.game_keys > 0)
            .values(game_keys=User.game_keys - 1)
            .execution_options(synchronize_session=False)
        )
        await self._reload(user_id)
        return getattr(result, "rowcount", 0) == 1

    async def spin_by_request(self, request_id: str) -> RoomSpin | None:
        stmt = select(RoomSpin).where(RoomSpin.request_id == request_id)
        return await self.session.scalar(stmt)

    async def add_spin(self, spin: RoomSpin) -> RoomSpin:
        self.session.add(spin)
        await self.session.flush()
        return spin

    async def sectors(self) -> list[RoomSector]:
        """The room's star wheel, in the order of its sectors."""
        return list(await self.session.scalars(select(RoomSector).order_by(RoomSector.id)))

    async def set_sectors(self, values: list[tuple[int, int]]) -> None:
        """Makes the wheel exactly `values` (stars, weight) with ids 1..N: the rows there are
        rewritten, rows past N are deleted, new ones added. Flushes; the caller commits."""
        rows = await self.sectors()
        for place, (stars, weight) in enumerate(values, start=1):
            if place <= len(rows):
                rows[place - 1].stars, rows[place - 1].weight = stars, weight
            else:
                self.session.add(RoomSector(id=place, stars=stars, weight=weight))
        for row in rows[len(values) :]:
            await self.session.delete(row)
        await self.session.flush()

    async def spin_wins_since(
        self, since: datetime, limit: int
    ) -> list[tuple[str, int, int, datetime]]:
        """The latest room spins since `since` (UTC) that paid stars, newest first: (first name,
        stars, id, created_at). Read through the index on `created_at`."""
        stmt = (
            select(User.first_name, RoomSpin.stars, RoomSpin.id, RoomSpin.created_at)
            .join(User, User.id == RoomSpin.user_id)
            .where(RoomSpin.created_at >= since, RoomSpin.stars > 0)
            .order_by(RoomSpin.created_at.desc(), RoomSpin.id.desc())
            .limit(limit)
        )
        return [
            (str(name), int(stars), int(spin), at)
            for name, stars, spin, at in (await self.session.execute(stmt)).all()
        ]

    async def history(self, user_id: int, before: int | None, limit: int) -> list[StarMove]:
        """The player's moves older than the move `before` (None: all of them), newest first."""
        stmt = select(StarMove).where(StarMove.user_id == user_id)
        if before is not None:
            stmt = stmt.where(StarMove.id < before)
        return list(await self.session.scalars(stmt.order_by(StarMove.id.desc()).limit(limit)))

    async def won_total(self, user_id: int) -> int:
        stmt = select(func.coalesce(func.sum(StarMove.amount), 0)).where(
            StarMove.user_id == user_id, StarMove.kind == "win"
        )
        return int(await self.session.scalar(stmt) or 0)


def iso(moment: datetime) -> str:
    return moment.isoformat() + "Z"  # created_at is stored in UTC without a zone
