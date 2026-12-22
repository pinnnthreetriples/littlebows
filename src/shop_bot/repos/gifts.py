from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.gifts import GameGift
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import StarMove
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

    async def _paid(self, user_id: int) -> tuple[int, list[tuple[int, int]], int]:
        """(the stars of the plays paid from the wallet, the packs bought as (tries, stars), how
        many plays were made on tries of packs or won ones)."""
        moves = await self.session.execute(
            select(func.coalesce(func.sum(-StarMove.amount), 0), func.count(StarMove.id)).where(
                StarMove.user_id == user_id, StarMove.kind == "spin"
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
            return int(stars), [], 0
        plays = await self.session.scalar(
            select(func.count(GamePlay.id)).where(
                GamePlay.user_id == user_id, GamePlay.source == "bought"
            )
        )
        return int(stars), bought, max(int(plays or 0) - int(paid_with_stars), 0)

    async def last_try(self, user_id: int) -> int:
        """The stars paid for the pack's try the player's latest play took, by the same count as
        `spent`; 0 when more tries were played than bought: it was a won one."""
        _, bought, left = await self._paid(user_id)
        for tries, cost in bought:
            if 0 < left <= tries:
                return cost * left // tries - cost * (left - 1) // tries
            left -= tries
        return 0

    async def spent(self, user_id: int) -> int:
        """The stars the player's plays cost: the plays paid from the wallet, and the bought tries
        already played, each at what it was bought for, the oldest first. Won tries are free: no
        more tries count than were bought."""
        total, bought, left = await self._paid(user_id)
        for tries, cost in bought:
            used = min(tries, left)
            total += cost * used // tries
            left -= used
        return total
