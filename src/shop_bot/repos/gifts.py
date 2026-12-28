from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.gifts import GameGift
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import StarMove
from shop_bot.repos.stats import PAID_AT, refunded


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

    async def spent(self, user_id: int) -> int:
        """The stars the player's plays cost: the plays paid from the wallet at once, and the tries
        bought with money and already played, each at what it was bought for, the first paid first.
        A pack pays only for plays made after it was paid: those before it were on tries it has
        nothing to do with (won ones). Tries bought from the account cost nothing here: their stars
        were won, and the same ones going round would fetch the gifts (games/tries_for_stars.py)."""
        moves = (StarMove.user_id == user_id, StarMove.amount < 0)
        stars = await self.session.scalar(
            select(func.coalesce(func.sum(-StarMove.amount), 0)).where(
                *moves, StarMove.kind == "spin"
            )
        )
        plays = select(func.count(GamePlay.id)).where(
            GamePlay.user_id == user_id, GamePlay.source == "bought"
        )
        # the plays paid from the wallet at once took no try
        at_once = select(func.count(StarMove.id)).where(*moves, StarMove.kind == "spin")
        early = plays.where(GamePlay.created_at < PAID_AT).correlate(Invoice).scalar_subquery()
        paid_early = (
            at_once.where(StarMove.created_at < PAID_AT).correlate(Invoice).scalar_subquery()
        )
        packs = await self.session.execute(
            select(Invoice.item, Invoice.stars, early - paid_early)
            .where(
                Invoice.user_id == user_id,
                Invoice.kind == "game_tries",
                Invoice.status == "delivered",
                Invoice.method.in_(("stars", "cryptobot")),
                Invoice.item > 0,
                ~refunded(),
            )
            .order_by(PAID_AT, Invoice.id)
        )
        total, bought = int(stars or 0), [(int(n), int(cost), int(at)) for n, cost, at in packs]
        if not bought:
            return total
        played = int(await self.session.scalar(plays) or 0)
        played -= int(await self.session.scalar(at_once) or 0)
        end = 0  # the plays that went before this pack's first
        for tries, cost, before in bought:
            start = max(end, before)
            used = min(tries, max(played - start, 0))
            total += cost * used // tries
            end = start + used
        return total
