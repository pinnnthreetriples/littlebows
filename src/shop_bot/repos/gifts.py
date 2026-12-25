from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.gifts import GameGift
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import StarMove
from shop_bot.repos.stats import refunded
from shop_bot.repos.wallet import PAID_WITH_STARS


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
        """The stars the player's plays cost: the plays and the tries paid from the wallet, and the
        tries bought with money and already played, each at what it was bought for, the oldest
        first. Won tries are free: no more tries count than were bought."""
        moves = await self.session.execute(
            select(func.coalesce(func.sum(-StarMove.amount), 0), PAID_WITH_STARS).where(
                StarMove.user_id == user_id, StarMove.kind.in_(("spin", "tries"))
            )
        )
        stars, paid_with_stars = moves.one()
        packs = await self.session.execute(
            select(Invoice.item, Invoice.stars)
            .where(
                Invoice.user_id == user_id,
                Invoice.kind == "game_tries",
                Invoice.status == "delivered",
                Invoice.method.in_(("stars", "cryptobot")),
                ~refunded(),
            )
            .order_by(Invoice.id)
        )
        bought = [(int(tries), int(cost)) for tries, cost in packs.all() if tries > 0]
        if not bought:
            return int(stars)
        plays = await self.session.scalar(
            select(func.count(GamePlay.id)).where(
                GamePlay.user_id == user_id, GamePlay.source == "bought"
            )
        )
        left, total = max(int(plays or 0) - int(paid_with_stars), 0), int(stars)
        for tries, cost in bought:
            used = min(tries, left)
            total += cost * used // tries
            left -= used
        return total
