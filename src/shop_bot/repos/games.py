from dataclasses import dataclass

from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.catalog import Product
from shop_bot.db.models.games import Game, GamePlay, GamePrize, GameTier
from shop_bot.db.models.shop import Order, User

TIER_FIELDS = ("title", "price_cents", "enabled", "level")


@dataclass(frozen=True)
class GameStats:
    plays: int
    revenue_cents: int  # stakes paid
    prize_cost_cents: int  # shop price of the prizes given


class GameRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def games(self, only_enabled: bool = False) -> list[Game]:
        stmt = select(Game).order_by(Game.sort, Game.id)
        if only_enabled:
            stmt = stmt.where(Game.enabled.is_(True))
        return list((await self.session.scalars(stmt)).all())

    async def game(self, game_id: int) -> Game | None:
        return await self.session.get(Game, game_id)

    async def game_by_kind(self, kind: str) -> Game | None:
        return await self.session.scalar(select(Game).where(Game.kind == kind))

    async def tiers(self, game_id: int, only_enabled: bool = False) -> list[GameTier]:
        stmt = select(GameTier).where(GameTier.game_id == game_id)
        if only_enabled:
            stmt = stmt.where(GameTier.enabled.is_(True))
        return list((await self.session.scalars(stmt.order_by(GameTier.level, GameTier.id))).all())

    async def game_with_tiers(self, game_id: int) -> tuple[Game, list[GameTier]] | None:
        game = await self.game(game_id)
        return None if game is None else (game, await self.tiers(game_id))

    async def tier(self, tier_id: int) -> GameTier | None:
        return await self.session.get(GameTier, tier_id)

    async def prize(self, prize_id: int) -> GamePrize | None:
        return await self.session.get(GamePrize, prize_id)

    async def prizes(self, tier_id: int) -> list[GamePrize]:
        """The tier's prizes in a stable order: a wheel segment is the index in this list."""
        stmt = select(GamePrize).where(GamePrize.tier_id == tier_id).order_by(GamePrize.id)
        return list((await self.session.scalars(stmt)).all())

    async def tiers_with_prizes(self, game_id: int) -> list[tuple[GameTier, list[GamePrize]]]:
        return [(tier, await self.prizes(tier.id)) for tier in await self.tiers(game_id)]

    async def has_prized_tier(self, game_id: int) -> bool:
        """An enabled tier with a prize: without one there is nothing to play for money."""
        found = await self.session.scalar(
            select(GameTier.id)
            .join(GamePrize, GamePrize.tier_id == GameTier.id)
            .where(GameTier.game_id == game_id, GameTier.enabled)
            .limit(1)
        )
        return found is not None

    async def add_tier(self, game_id: int, title: str, price_cents: int) -> GameTier:
        top = await self.session.scalar(
            select(func.max(GameTier.level)).where(GameTier.game_id == game_id)
        )
        tier = GameTier(game_id=game_id, level=(top or 0) + 1, title=title, price_cents=price_cents)
        self.session.add(tier)
        await self.session.flush()
        return tier

    async def update_tier(self, tier_id: int, **values: object) -> None:
        values = {k: v for k, v in values.items() if k in TIER_FIELDS}
        if values:
            await self.session.execute(
                update(GameTier).where(GameTier.id == tier_id).values(**values)
            )

    async def delete_tier(self, tier_id: int) -> None:
        await self.session.execute(delete(GamePrize).where(GamePrize.tier_id == tier_id))
        await self.session.execute(delete(GameTier).where(GameTier.id == tier_id))

    async def add_prize(self, tier_id: int, product_id: int, weight: int = 1) -> GamePrize:
        prize = GamePrize(tier_id=tier_id, product_id=product_id, weight=weight)
        self.session.add(prize)
        await self.session.flush()
        return prize

    async def update_prize(self, prize_id: int, weight: int) -> None:
        stmt = update(GamePrize).where(GamePrize.id == prize_id)
        await self.session.execute(stmt.values(weight=weight))

    async def delete_prize(self, prize_id: int) -> None:
        await self.session.execute(delete(GamePrize).where(GamePrize.id == prize_id))

    async def play_by_request(self, request_id: str) -> GamePlay | None:
        stmt = select(GamePlay).where(GamePlay.request_id == request_id)
        return await self.session.scalar(stmt)

    async def play_by_id(self, play_id: int) -> GamePlay | None:
        return await self.session.get(GamePlay, play_id)

    async def recent_wins(self, limit: int) -> list[tuple[str, str]]:
        """(first name, prize name) of the latest plays, newest first."""
        stmt = (
            select(User.first_name, Order.product_name)
            .select_from(GamePlay)
            .join(User, User.id == GamePlay.user_id)
            .join(Order, Order.id == GamePlay.order_id)
            .order_by(GamePlay.id.desc())
            .limit(limit)
        )
        return [(str(name), str(prize)) for name, prize in (await self.session.execute(stmt)).all()]

    async def has_free_play(self, user_id: int, game_id: int) -> bool:
        stmt = select(GamePlay.id).where(
            GamePlay.user_id == user_id, GamePlay.game_id == game_id, GamePlay.free.is_(True)
        )
        return await self.session.scalar(stmt.limit(1)) is not None

    async def last_play(self, user_id: int, game_id: int | None = None) -> GamePlay | None:
        stmt = select(GamePlay).where(GamePlay.user_id == user_id)
        if game_id is not None:
            stmt = stmt.where(GamePlay.game_id == game_id)
        return await self.session.scalar(stmt.order_by(GamePlay.id.desc()).limit(1))

    async def stats(self) -> dict[int, GameStats]:
        """Per game id: plays, stakes taken and the shop price of the prizes given."""
        stmt = (
            select(
                GamePlay.game_id,
                func.count(),
                func.coalesce(func.sum(GamePlay.price_cents), 0),
                func.coalesce(func.sum(Product.price_cents), 0),
            )
            .outerjoin(Product, Product.id == GamePlay.product_id)
            .group_by(GamePlay.game_id)
        )
        rows = (await self.session.execute(stmt)).all()
        return {int(g): GameStats(int(n), int(rev), int(cost)) for g, n, rev, cost in rows}
