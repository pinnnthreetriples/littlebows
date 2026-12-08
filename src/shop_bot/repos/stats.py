from dataclasses import dataclass

from sqlalchemy import ColumnElement, Select, distinct, exists, func, select, union
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.invoices import CRYPTO_METHODS, Invoice
from shop_bot.db.models.shop import PromoCode, PromoUse, StarsPayment, User
from shop_bot.db.models.videos import VideoIssue
from shop_bot.repos.span import Span

# Invoices whose money is in (refunded ones are out). "promo" invoices cost nothing.
PAID = ("paid", "delivering", "delivered")
# When an invoice's money came in: the moment it was paid, else when it was made.
PAID_AT = func.coalesce(Invoice.paid_at, Invoice.created_at)


def refunded() -> ColumnElement[bool]:
    """The invoice's Stars were taken back. After delivery the invoice stays "delivered" (the
    goods cannot be taken back); only its Stars payment says "refunded"."""
    return exists().where(
        StarsPayment.charge_id == Invoice.stars_charge_id, StarsPayment.status == "refunded"
    )


def kept() -> tuple[ColumnElement[bool], ColumnElement[bool]]:
    """Paid invoices whose money is still ours: what revenue and purchases are made of."""
    return Invoice.status.in_(PAID), ~refunded()


@dataclass(frozen=True)
class Money:
    stars: int = 0
    cents: int = 0

    def __add__(self, other: "Money") -> "Money":
        return Money(self.stars + other.stars, self.cents + other.cents)


class StatsRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def _count(self, stmt: Select) -> int:
        return int(await self.session.scalar(stmt) or 0)

    async def users_in(self, span: Span) -> int:
        """People who joined in the span; `ALL_TIME` counts every user."""
        stmt = select(func.count()).select_from(User).where(*span.bounds(User.created_at))
        return await self._count(stmt)

    async def active_users(self, span: Span) -> int:
        """People who played or paid in the period: the bot keeps no other trace of activity."""
        played = select(GamePlay.user_id).where(*span.bounds(GamePlay.created_at))
        paid = select(Invoice.user_id).where(*kept(), *span.bounds(PAID_AT))
        both = union(played, paid).subquery()
        return await self._count(select(func.count()).select_from(both))

    async def revenue(self, span: Span) -> dict[str, Money]:
        """What was paid, by kind of goods: Stars through Telegram, dollars through CryptoBot."""
        stmt = select(
            Invoice.kind,
            func.coalesce(func.sum(Invoice.stars), 0),
            func.coalesce(func.sum(Invoice.cents), 0),
            Invoice.method,
        ).where(*kept(), Invoice.method.in_(("stars", *CRYPTO_METHODS)), *span.bounds(PAID_AT))
        found: dict[str, Money] = {}
        for kind, stars, cents, method in (
            await self.session.execute(stmt.group_by(Invoice.kind, Invoice.method))
        ).all():
            part = Money(stars=int(stars)) if method == "stars" else Money(cents=int(cents))
            found[kind] = found.get(kind, Money()) + part
        return found

    async def tries_bought(self, span: Span) -> int:
        """Game tries in the packs paid for in the span: the same payments as the tries line of
        `revenue` (Stars or dollars, not refunded), each adding its pack size (`item`)."""
        stmt = select(func.coalesce(func.sum(Invoice.item), 0)).where(
            *kept(),
            Invoice.kind == "game_tries",
            Invoice.method.in_(("stars", *CRYPTO_METHODS)),
            *span.bounds(PAID_AT),
        )
        return await self._count(stmt)

    async def refunded_stars(self, span: Span, kind: str | None = None) -> int:
        """Stars Telegram took back (before or after the goods were given), by payment date;
        `kind` narrows it to one kind of goods."""
        stmt = select(func.coalesce(func.sum(Invoice.stars), 0)).where(
            refunded(), Invoice.method == "stars", *span.bounds(PAID_AT)
        )
        if kind is not None:
            stmt = stmt.where(Invoice.kind == kind)
        return await self._count(stmt)

    async def videos_issued(self, span: Span) -> int:
        stmt = select(func.count()).select_from(VideoIssue)
        return await self._count(stmt.where(*span.bounds(VideoIssue.created_at)))

    async def plays(self, span: Span, game_id: int | None = None) -> tuple[int, int]:
        """(free plays, paid plays) of the games, or of one game."""
        stmt = (
            select(GamePlay.free, func.count())
            .where(*span.bounds(GamePlay.created_at))
            .group_by(GamePlay.free)
        )
        if game_id is not None:
            stmt = stmt.where(GamePlay.game_id == game_id)
        found = {bool(free): int(n) for free, n in (await self.session.execute(stmt)).all()}
        return found.get(True, 0), found.get(False, 0)

    async def promo_uses(self, span: Span) -> int:
        stmt = select(func.count()).select_from(PromoUse)
        return await self._count(stmt.where(*span.bounds(PromoUse.used_at)))

    async def purchases_of(self, user_id: int) -> tuple[int, Money]:
        """(paid purchases, what the user paid) of one user."""
        stmt = select(Invoice.stars, Invoice.cents, Invoice.method).where(
            Invoice.user_id == user_id,
            *kept(),
            Invoice.method.in_(("stars", *CRYPTO_METHODS)),
        )
        rows = (await self.session.execute(stmt)).all()
        total = Money(
            stars=sum(r.stars for r in rows if r.method == "stars"),
            cents=sum(r.cents for r in rows if r.method in CRYPTO_METHODS),
        )
        return len(rows), total

    async def sources(self, limit: int = 10) -> list[tuple[str, int]]:
        stmt = (
            select(User.source, func.count())
            .where(User.source.is_not(None))
            .group_by(User.source)
            .order_by(func.count().desc())
            .limit(limit)
        )
        return [(str(row[0]), int(row[1])) for row in await self.session.execute(stmt)]

    async def sources_in(self, span: Span, limit: int | None = None) -> list[tuple[str, int]]:
        """The ?start= tags of the people who joined in the span, the most common first."""
        stmt = (
            select(User.source, func.count())
            .where(User.source.is_not(None), *span.bounds(User.created_at))
            .group_by(User.source)
            .order_by(func.count().desc(), User.source)
            .limit(limit)
        )
        return [(str(row[0]), int(row[1])) for row in await self.session.execute(stmt)]

    async def active_split(self, span: Span) -> tuple[int, int, int]:
        """(played, paid, joined in the span) of the people `active_users` counts."""
        played_at, paid_at = span.bounds(GamePlay.created_at), (*kept(), *span.bounds(PAID_AT))
        played = select(GamePlay.user_id).where(*played_at)
        paid = select(Invoice.user_id).where(*paid_at)
        both = union(played, paid).subquery()
        joined = select(func.count()).select_from(both).join(User, User.id == both.c.user_id)
        return (
            await self._count(select(func.count(distinct(GamePlay.user_id))).where(*played_at)),
            await self._count(select(func.count(distinct(Invoice.user_id))).where(*paid_at)),
            await self._count(joined.where(*span.bounds(User.created_at))),
        )

    async def promo_codes(self, span: Span) -> tuple[int, list[tuple[str | None, int]]]:
        """(people, uses by code, the most used first) of the uses `promo_uses` counts; a deleted
        code is None."""
        where = span.bounds(PromoUse.used_at)
        people = select(func.count(distinct(PromoUse.user_id))).where(*where)
        by_code = (
            select(PromoCode.code, func.count())
            .select_from(PromoUse)
            .outerjoin(PromoCode, PromoCode.id == PromoUse.promo_id)
            .where(*where)
            .group_by(PromoCode.code)
            .order_by(func.count().desc(), PromoCode.code)
        )
        rows: list[tuple[str | None, int]] = [
            (code, int(n)) for code, n in await self.session.execute(by_code)
        ]
        return await self._count(people), rows
