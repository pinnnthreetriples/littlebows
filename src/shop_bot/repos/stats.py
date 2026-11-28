from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import ColumnElement, Select, exists, func, select, union
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.invoices import CRYPTO_METHODS, Invoice
from shop_bot.db.models.shop import PromoUse, StarsPayment, User
from shop_bot.db.models.videos import VideoIssue

# Invoices whose money is in (refunded ones are out). "promo" invoices cost nothing.
PAID = ("paid", "delivering", "delivered")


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

    async def users_since(self, since: datetime | None) -> int:
        stmt = select(func.count()).select_from(User)
        if since is not None:
            stmt = stmt.where(User.created_at >= since)
        return await self._count(stmt)

    async def active_users(self, since: datetime | None) -> int:
        """People who played or paid in the period: the bot keeps no other trace of activity."""
        played = select(GamePlay.user_id)
        paid = select(Invoice.user_id).where(*kept())
        if since is not None:
            played = played.where(GamePlay.created_at >= since)
            paid = paid.where(func.coalesce(Invoice.paid_at, Invoice.created_at) >= since)
        both = union(played, paid).subquery()
        return await self._count(select(func.count()).select_from(both))

    async def revenue(self, since: datetime | None) -> dict[str, Money]:
        """What was paid, by kind of goods: Stars through Telegram, dollars through CryptoBot."""
        paid_at = func.coalesce(Invoice.paid_at, Invoice.created_at)
        stmt = select(
            Invoice.kind,
            func.coalesce(func.sum(Invoice.stars), 0),
            func.coalesce(func.sum(Invoice.cents), 0),
            Invoice.method,
        ).where(*kept(), Invoice.method.in_(("stars", *CRYPTO_METHODS)))
        if since is not None:
            stmt = stmt.where(paid_at >= since)
        found: dict[str, Money] = {}
        for kind, stars, cents, method in (
            await self.session.execute(stmt.group_by(Invoice.kind, Invoice.method))
        ).all():
            part = Money(stars=int(stars)) if method == "stars" else Money(cents=int(cents))
            found[kind] = found.get(kind, Money()) + part
        return found

    async def refunded_stars(self, since: datetime | None, kind: str | None = None) -> int:
        """Stars Telegram took back (before or after the goods were given), by payment date;
        `kind` narrows it to one kind of goods."""
        stmt = select(func.coalesce(func.sum(Invoice.stars), 0)).where(
            refunded(), Invoice.method == "stars"
        )
        if kind is not None:
            stmt = stmt.where(Invoice.kind == kind)
        if since is not None:
            stmt = stmt.where(func.coalesce(Invoice.paid_at, Invoice.created_at) >= since)
        return await self._count(stmt)

    async def videos_issued(self, since: datetime | None) -> int:
        stmt = select(func.count()).select_from(VideoIssue)
        if since is not None:
            stmt = stmt.where(VideoIssue.created_at >= since)
        return await self._count(stmt)

    async def plays(self, since: datetime | None, game_id: int | None = None) -> tuple[int, int]:
        """(free plays, paid plays) of the games, or of one game."""
        stmt = select(GamePlay.free, func.count()).group_by(GamePlay.free)
        if since is not None:
            stmt = stmt.where(GamePlay.created_at >= since)
        if game_id is not None:
            stmt = stmt.where(GamePlay.game_id == game_id)
        found = {bool(free): int(n) for free, n in (await self.session.execute(stmt)).all()}
        return found.get(True, 0), found.get(False, 0)

    async def promo_uses(self, since: datetime | None) -> int:
        stmt = select(func.count()).select_from(PromoUse)
        if since is not None:
            stmt = stmt.where(PromoUse.used_at >= since)
        return await self._count(stmt)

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
