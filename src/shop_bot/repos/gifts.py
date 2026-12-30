from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.gifts import GameGift
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import BOUGHT, StarMove
from shop_bot.repos.pack_history import DeliveredPack, packs_before
from shop_bot.repos.stats import refunded


class GiftRepo:
    """The gifts for the stars spent in the games: what was spent and what was taken."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def taken(self, user_id: int) -> dict[str, GameGift]:
        rows = await self.session.scalars(select(GameGift).where(GameGift.user_id == user_id))
        return {row.kind: row for row in rows}

    async def add(self, gift: GameGift) -> GameGift:
        self.session.add(gift)
        await self.session.flush()
        return gift

    async def _money_packs(self, user_id: int) -> list[DeliveredPack]:
        stmt = select(
            Invoice.id,
            Invoice.stars,
            Invoice.item,
            Invoice.discount_pct,
            Invoice.delivered_at,
            Invoice.paid_at,
            Invoice.created_at,
        ).where(
            Invoice.user_id == user_id,
            Invoice.kind == "game_tries",
            Invoice.status == "delivered",
            Invoice.method.in_(("stars", "cryptobot")),
            Invoice.item > 0,
            ~refunded(),
        )
        return [
            DeliveredPack(inv_id, cost, tries, off, d_at or p_at or c_at)
            for inv_id, cost, tries, off, d_at, p_at, c_at in (
                await self.session.execute(stmt)
            ).all()
        ]

    async def spent(self, user_id: int) -> int:
        """The stars the player's plays cost: the plays paid from the wallet at once, and the tries
        bought with money and already played, each at what it was bought for, the first delivered
        first. A pack pays only for plays made after its tries were delivered: those before it were
        on tries it has nothing to do with. Tries bought from the account cost nothing here: their
        stars were won, and the same ones going round would fetch the gifts (games/tries_for_stars.py)."""
        moves = (StarMove.user_id == user_id, StarMove.amount < 0)
        stars = await self.session.scalar(
            select(func.coalesce(func.sum(-StarMove.amount), 0)).where(
                *moves, StarMove.kind == "spin"
            )
        )
        delivered = await self._money_packs(user_id)
        total = int(stars or 0)
        if not delivered:
            return total
        bought = await packs_before(
            self.session, user_id, delivered, include_videos=False, negative_spins_only=True
        )
        plays = select(func.count(GamePlay.id)).where(
            GamePlay.user_id == user_id, GamePlay.source == BOUGHT
        )
        at_once = select(func.count(StarMove.id)).where(*moves, StarMove.kind == "spin")
        played = int(await self.session.scalar(plays) or 0)
        played -= int(await self.session.scalar(at_once) or 0)
        end = 0  # the plays that went before this pack's first
        for cost, tries, _off, before in bought:
            start = max(end, before)
            used = min(tries, max(played - start, 0))
            total += cost * used // tries
            end = start + used
        return total
