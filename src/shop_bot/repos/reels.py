"""The prizes and the spins of «Барабаны» (db/models/reels.py), and what tells its plays from those
of the games that share the common pool."""

from sqlalchemy import ColumnElement, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import Game, GamePlay
from shop_bot.db.models.reels import KIND, ReelPrize, ReelSpin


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
