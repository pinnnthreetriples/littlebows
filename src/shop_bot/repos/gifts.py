from datetime import datetime

from sqlalchemy import ColumnElement, case, exists, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.gifts import GameGift
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import BOUGHT, StarMove, TryKeyMove
from shop_bot.repos.stats import PAID_AT, refunded


def _plays_before(
    user_id: int,
) -> tuple[ColumnElement[datetime], ColumnElement[int], ColumnElement[int]]:
    """(delivered_at, buy_move_id, bought plays spent before this invoice's tries were delivered)."""
    delivered_at = func.coalesce(Invoice.delivered_at, PAID_AT)
    bought_move = (TryKeyMove.user_id == user_id, TryKeyMove.what == BOUGHT)
    buy_id = (
        select(func.min(TryKeyMove.id))
        .where(*bought_move, TryKeyMove.kind == "buy", TryKeyMove.ref == Invoice.id)
        .correlate(Invoice)
        .scalar_subquery()
    )
    has_move = exists().where(
        *bought_move, TryKeyMove.kind == "play", TryKeyMove.ref == GamePlay.id
    )
    bought_play = (
        GamePlay.user_id == user_id,
        GamePlay.source == BOUGHT,
        GamePlay.created_at < delivered_at,
    )
    queries = (
        select(func.coalesce(func.sum(-TryKeyMove.amount), 0)).where(
            *bought_move, TryKeyMove.kind == "play", TryKeyMove.id < buy_id
        ),
        select(func.count(GamePlay.id)).where(*bought_play, ~has_move),
        select(func.count(GamePlay.id)).where(*bought_play),
        select(func.count(StarMove.id)).where(
            StarMove.user_id == user_id,
            StarMove.amount < 0,
            StarMove.kind == "spin",
            StarMove.created_at < delivered_at,
        ),
    )
    ledger, unledgered, early, paid_early = (
        q.correlate(Invoice).scalar_subquery() for q in queries
    )
    before = case((buy_id.is_not(None), ledger + unledgered - paid_early), else_=early - paid_early)
    return delivered_at, buy_id, before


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
        plays = select(func.count(GamePlay.id)).where(
            GamePlay.user_id == user_id, GamePlay.source == BOUGHT
        )
        # the plays paid from the wallet at once took no try
        at_once = select(func.count(StarMove.id)).where(*moves, StarMove.kind == "spin")
        delivered_at, buy_id, before_pack = _plays_before(user_id)
        packs = await self.session.execute(
            select(Invoice.item, Invoice.stars, before_pack)
            .where(
                Invoice.user_id == user_id,
                Invoice.kind == "game_tries",
                Invoice.status == "delivered",
                Invoice.method.in_(("stars", "cryptobot")),
                Invoice.item > 0,
                ~refunded(),
            )
            .order_by(delivered_at, buy_id, Invoice.id)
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
