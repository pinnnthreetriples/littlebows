"""Writes the owner's record of the plays (services/games/journal.py); game_report.py reads it."""

from datetime import datetime, timedelta

from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.play_stats import GameConfig, GameEvent, GameKey, GameRefusal, PlayStat
from shop_bot.db.models.room import StarMove
from shop_bot.db.models.shop import User

KEPT = timedelta(days=365)  # the page's events and the refusals; the plays are kept for good


class PlayStatsRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def config(self, kind: str, digest: str, data: dict) -> int:
        """The id of these numbers, saved when they are new."""
        stmt = select(GameConfig.id).where(GameConfig.digest == digest)
        known = await self.session.scalar(stmt)
        if known is not None:
            return known
        row = GameConfig(kind=kind, digest=digest, data=data)
        self.session.add(row)
        await self.session.flush()
        return row.id

    async def paid_from_wallet(self, play_id: int) -> int:
        """The game stars the play itself took; 0 when it spent a try."""
        stmt = select(func.coalesce(func.sum(-StarMove.amount), 0)).where(
            StarMove.user_id
            == select(GamePlay.user_id).where(GamePlay.id == play_id).scalar_subquery(),
            StarMove.kind == "spin",
            StarMove.ref == play_id,
        )
        return int(await self.session.scalar(stmt) or 0)

    async def chosen(self, play_id: int, at: datetime, late: bool) -> None:
        """A play made before these records has none: nothing to write."""
        await self.session.execute(
            update(PlayStat)
            .where(PlayStat.play_id == play_id)
            .values(chosen_at=at, late=late)
            .execution_options(synchronize_session=False)
        )

    async def hats(self, user_id: int, play_id: int, hats: str) -> None:
        """The hats the player opened in the play, his own only. The page may tell twice (when it
        is hidden and at the end): the longer story stays."""
        mine = select(GamePlay.id).where(GamePlay.id == play_id, GamePlay.user_id == user_id)
        await self.session.execute(
            update(PlayStat)
            .where(
                PlayStat.play_id.in_(mine),
                func.length(func.coalesce(PlayStat.hats, "")) < len(hats),
            )
            .values(hats=hats)
            .execution_options(synchronize_session=False)
        )

    async def spend_key(self, user_id: int, spin_id: int) -> None:
        """The oldest key goes first. Keys older than their records have no row: while the player
        still had such a key (more keys than rows), it is the one spent."""
        waiting = select(func.count()).where(GameKey.user_id == user_id, GameKey.spin_id.is_(None))
        left = await self.session.scalar(select(User.game_keys).where(User.id == user_id))
        rows = int(await self.session.scalar(waiting) or 0)
        if rows < int(left or 0) + 1:  # the key is taken already: before it there was one more
            return
        oldest = (
            select(GameKey.id)
            .where(GameKey.user_id == user_id, GameKey.spin_id.is_(None))
            .order_by(GameKey.id)
            .limit(1)
            .scalar_subquery()
        )
        await self.session.execute(
            update(GameKey)
            .where(GameKey.id == oldest)
            .values(spin_id=spin_id)
            .execution_options(synchronize_session=False)
        )

    async def forget_events(self, now: datetime) -> None:
        for old in (GameEvent, GameRefusal):
            await self.session.execute(delete(old).where(old.created_at < now - KEPT))
