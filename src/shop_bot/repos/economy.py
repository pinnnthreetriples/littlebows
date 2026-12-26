"""What the games took and gave in a stretch of time, for the owner's «ДЕНЬГИ» tab
(services/games/economy_report.py). Read from what the games already write: the ledger of the
game stars (StarMove), the plays, the room's spins, the payouts and the won discounts. Times are
naive UTC, as the database keeps them."""

from dataclasses import dataclass

from sqlalchemy import case, distinct, func, literal, or_, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.discounts import WonDiscount
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.payout import PayoutCorrection
from shop_bot.db.models.room import Payout, RoomSpin, StarMove
from shop_bot.db.models.shop import PromoCode, User
from shop_bot.repos.reels import pool_plays
from shop_bot.repos.span import Span, others
from shop_bot.repos.stats import PAID_AT, refunded
from shop_bot.services.games.policy import BOUGHT

PRIZES = ("video", "tries", "discount", "empty")
# The packs of tries paid with money (a 100% code's cost nothing) that were given.
PACKS_PAID = (
    Invoice.kind == "game_tries",
    Invoice.status == "delivered",
    Invoice.stars > 0,
    ~refunded(),
)


@dataclass(frozen=True)
class Plays:
    """The plays of one kind of try: how many, by how many players, and what they gave."""

    plays: int = 0
    players: int = 0
    video: int = 0
    tries: int = 0
    discount: int = 0
    empty: int = 0


@dataclass(frozen=True)
class Payers:
    """The players who paid in the span (a top-up or a pack of tries): all of them, those for whom it
    was the first payment ever, and those who had paid at least twice by the span's end."""

    all: int = 0
    new: int = 0
    repeat: int = 0


class EconomyRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def moves(self, span: Span) -> dict[str, int]:
        """The sum of the ledger's moves by kind (a spend is negative)."""
        stmt = (
            select(StarMove.kind, func.coalesce(func.sum(StarMove.amount), 0))
            .where(*span.bounds(StarMove.created_at, StarMove.user_id))
            .group_by(StarMove.kind)
        )
        return {str(kind): int(total) for kind, total in (await self.session.execute(stmt)).all()}

    async def tries_sold(self, span: Span) -> int:
        """The stars the packs of tries were sold for (a CryptoBot one: its price in stars), without
        the refunded ones."""
        stmt = select(func.coalesce(func.sum(Invoice.stars), 0)).where(
            *PACKS_PAID, *span.bounds(PAID_AT, Invoice.user_id)
        )
        return int(await self.session.scalar(stmt) or 0)

    async def from_account(self, span: Span) -> tuple[int, int]:
        """(tries, stars) of the packs of tries bought from the players' accounts: no money."""
        stmt = select(
            func.coalesce(func.sum(StarMove.ref), 0), func.coalesce(func.sum(-StarMove.amount), 0)
        ).where(StarMove.kind == "tries", *span.bounds(StarMove.created_at, StarMove.user_id))
        tries, stars = (await self.session.execute(stmt)).one()
        return int(tries or 0), int(stars or 0)

    async def keys_sold(self, span: Span) -> tuple[int, int]:
        """The keys got for videos sold from the plays of the span: (pool games', all)."""
        pool = case((pool_plays(), GamePlay.deck_sold), else_=0)
        stmt = select(
            func.coalesce(func.sum(pool), 0), func.coalesce(func.sum(GamePlay.deck_sold), 0)
        ).where(GamePlay.deck_sold > 0, *span.bounds(GamePlay.created_at, GamePlay.user_id))
        found, every = (await self.session.execute(stmt)).one()
        return int(found), int(every or 0)

    async def corrections(self, limit: int) -> list[PayoutCorrection]:
        """The last recounts of the weekly correction, newest first."""
        stmt = select(PayoutCorrection).order_by(PayoutCorrection.id.desc()).limit(limit)
        return list(await self.session.scalars(stmt))

    async def plays(self, span: Span, paid: bool) -> Plays:
        """The pool games' plays on bought tries (`paid`) or on free and won ones."""
        kind = case(
            (GamePlay.videos_count > 0, "video"),
            (GamePlay.tries_count > 0, "tries"),
            (GamePlay.discount_pct > 0, "discount"),
            else_="empty",
        )
        mine = (GamePlay.source == BOUGHT) if paid else (GamePlay.source != BOUGHT)
        where = (mine, pool_plays(), *span.bounds(GamePlay.created_at, GamePlay.user_id))
        rows = (
            await self.session.execute(select(kind, func.count()).where(*where).group_by(kind))
        ).all()
        found = {str(name): int(count) for name, count in rows}
        players = await self.session.scalar(
            select(func.count(distinct(GamePlay.user_id))).where(*where)
        )
        return Plays(sum(found.values()), int(players or 0), *(found.get(p, 0) for p in PRIZES))

    async def room(self, span: Span) -> tuple[int, int]:
        """The room's spins and the stars they gave."""
        stmt = select(func.count(), func.coalesce(func.sum(RoomSpin.stars), 0)).where(
            *span.bounds(RoomSpin.created_at, RoomSpin.user_id)
        )
        spins, stars = (await self.session.execute(stmt)).one()
        return int(spins), int(stars)

    async def paid_out(self, span: Span) -> int:
        """The stars of the payouts the owner sent in the span."""
        sent = [Payout.status == "sent", *others(Payout.user_id, span.without)]
        if span.since is not None:
            sent.append(Payout.sent_at >= span.since)
        if span.until is not None:
            sent.append(Payout.sent_at < span.until)
        stmt = select(func.coalesce(func.sum(Payout.amount), 0)).where(*sent)
        return int(await self.session.scalar(stmt) or 0)

    async def waiting(self, without: frozenset[int]) -> int:
        """The stars of the payouts that wait for the owner now, those of `without` left out."""
        stmt = select(func.coalesce(func.sum(Payout.amount), 0)).where(
            Payout.status == "new", *others(Payout.user_id, without)
        )
        return int(await self.session.scalar(stmt) or 0)

    async def balances(self, without: frozenset[int]) -> tuple[int, int]:
        """The game stars the players hold now, those of `without` left out: all of them, and
        those that can be taken out."""
        stmt = select(
            func.coalesce(func.sum(User.game_stars), 0),
            func.coalesce(func.sum(User.game_stars_out), 0),
        ).where(*others(User.id, without))
        held, out = (await self.session.execute(stmt)).one()
        return int(held), int(out)

    async def gifts(self, span: Span) -> dict[str, int]:
        """What the daily streak gave (services/games/streak.py), by kind: the sum of its amounts,
        for coupons their number."""
        kind = GamePlay.streak_gift
        given = case((kind == "coupon", 1), else_=GamePlay.streak_amount)
        stmt = (
            select(kind, func.sum(given))
            .where(kind != "", *span.bounds(GamePlay.created_at, GamePlay.user_id))
            .group_by(kind)
        )
        return {str(name): int(total) for name, total in (await self.session.execute(stmt)).all()}

    async def discounts(self, span: Span, gift: bool = False) -> tuple[int, int]:
        """The discounts the games gave in the span (`gift`: the daily streak's coupons, which are
        recorded without a game), and how many of them a paid purchase used."""
        of_game = or_(WonDiscount.game_id.is_not(None), WonDiscount.play_id.is_not(None))
        used = func.coalesce(func.sum(func.min(func.coalesce(PromoCode.uses, 0), 1)), 0)
        stmt = (
            select(func.count(), used)
            .select_from(WonDiscount)
            .outerjoin(PromoCode, PromoCode.id == WonDiscount.promo_id)
            .where(
                ~of_game if gift else of_game, *span.bounds(WonDiscount.won_at, WonDiscount.user_id)
            )
        )
        won, spent = (await self.session.execute(stmt)).one()
        return int(won), int(spent)

    async def payers(self, span: Span) -> Payers:
        paid = union_all(
            select(StarMove.user_id, StarMove.created_at.label("at")).where(
                StarMove.kind == "topup"
            ),
            select(Invoice.user_id, PAID_AT.label("at")).where(*PACKS_PAID),
        ).subquery()
        first, last = func.min(paid.c.at), func.max(paid.c.at)
        per_user = select(
            paid.c.user_id, first.label("first"), last.label("last"), func.count().label("n")
        )
        if span.until is not None:
            per_user = per_user.where(paid.c.at < span.until)
        rows = per_user.group_by(paid.c.user_id).subquery()
        in_span = span.bounds(rows.c.last, rows.c.user_id)
        new = (
            case((rows.c.first >= span.since, 1), else_=0) if span.since is not None else literal(1)
        )
        stmt = select(
            func.count(),
            func.coalesce(func.sum(new), 0),
            func.coalesce(func.sum(case((rows.c.n >= 2, 1), else_=0)), 0),
        ).where(*in_span)
        every, fresh, again = (await self.session.execute(stmt)).one()
        return Payers(int(every), int(fresh), int(again))
