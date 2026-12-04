"""What the admins are told about premium copies: a sale once, an unpaid-for copy (money taken, no
copy left) once and then every day until it is marked handled. `alerted_at` is the one memory:
empty until the first message, then the moment of the last one."""

from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import and_, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.premium import PremiumOffer, PremiumPurchase
from shop_bot.db.models.shop import User
from shop_bot.repos import premium_stock as stock

REMIND_EVERY = timedelta(days=1)


@dataclass(frozen=True)
class Alert:
    """A copy the admins are to hear about, with who bought it and what was paid."""

    purchase_id: int
    offer_id: int
    offer_name: str
    status: str
    first: bool
    user_id: int
    username: str | None
    first_name: str
    method: str
    stars: int
    cents: int
    # A copy owed back because the video could not be queued (not because no copy was left).
    undelivered: bool = False


async def due(session: AsyncSession, now: datetime) -> list[Alert]:
    """The copies to announce now: new sales, and the copies owed back that were never announced
    or not for a day."""
    owed = and_(
        PremiumPurchase.status == "refund_due",
        or_(
            PremiumPurchase.alerted_at.is_(None),
            PremiumPurchase.alerted_at <= now - REMIND_EVERY,
        ),
    )
    sold = and_(PremiumPurchase.status == "sold", PremiumPurchase.alerted_at.is_(None))
    rows = await session.execute(
        select(PremiumPurchase, PremiumOffer.name, User, Invoice)
        .join(PremiumOffer, PremiumOffer.id == PremiumPurchase.offer_id)
        .join(User, User.id == PremiumPurchase.user_id)
        .outerjoin(Invoice, Invoice.id == PremiumPurchase.invoice_id)
        .where(or_(owed, sold))
        .order_by(PremiumPurchase.id)
    )
    return [
        Alert(
            purchase.id,
            purchase.offer_id,
            name,
            purchase.status,
            purchase.alerted_at is None,
            user.id,
            user.username,
            user.first_name,
            invoice.method if invoice else "",
            invoice.stars if invoice else 0,
            invoice.cents if invoice else 0,
            purchase.order_id is not None and purchase.status == "refund_due",
        )
        for purchase, name, user, invoice in rows
    ]


@dataclass(frozen=True)
class Striker:
    """A buyer whose holds keep ending unpaid, with the rows not yet reported."""

    username: str | None
    first_name: str
    expired: int
    purchase_ids: list[int]


async def strikers(session: AsyncSession, now: datetime, strikes: int) -> list[Striker]:
    """The buyers with at least `strikes` holds ended unpaid in the last day that no admin was
    told about yet (`strikes` below 1 switches the pause and these notices off)."""
    if strikes < 1:
        return []
    rows = await session.execute(
        select(PremiumPurchase.id, User)
        .join(User, User.id == PremiumPurchase.user_id)
        .where(
            PremiumPurchase.status == stock.EXPIRED,
            PremiumPurchase.alerted_at.is_(None),
            PremiumPurchase.expires_at <= now,
            PremiumPurchase.expires_at > now - REMIND_EVERY,
        )
        .order_by(PremiumPurchase.id)
    )
    unreported: dict[int, tuple[User, list[int]]] = {}
    for purchase_id, user in rows:
        unreported.setdefault(user.id, (user, []))[1].append(purchase_id)
    found = []
    for user, ids in unreported.values():
        total = await stock.expired_holds(session, user.id, now)
        if total >= strikes:
            found.append(Striker(user.username, user.first_name, total, ids))
    return found


async def mark_alerted(session: AsyncSession, purchase_ids: list[int], now: datetime) -> None:
    await session.execute(
        update(PremiumPurchase).where(PremiumPurchase.id.in_(purchase_ids)).values(alerted_at=now)
    )


async def mark_handled(session: AsyncSession, purchase_id: int) -> bool:
    """The admins returned the money of a copy that was owed back: no more reminders."""
    result = await session.execute(
        update(PremiumPurchase)
        .where(PremiumPurchase.id == purchase_id, PremiumPurchase.status == "refund_due")
        .values(status="refunded")
    )
    return bool(getattr(result, "rowcount", 0) == 1)
