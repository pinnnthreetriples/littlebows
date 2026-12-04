"""What the premium screens list: the offers a buyer can open, who bought an offer, and the
payments that are owed back."""

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.premium import PremiumOffer, PremiumPurchase
from shop_bot.db.models.shop import User

LISTED = ("on_sale", "sold_out_manual")


@dataclass(frozen=True)
class Entry:
    """A copy with its buyer and what was paid for it."""

    purchase_id: int
    offer_id: int
    offer_name: str
    status: str
    user_id: int
    username: str | None
    first_name: str
    method: str
    stars: int
    cents: int
    at: datetime


async def listed(session: AsyncSession) -> list[PremiumOffer]:
    """The offers a buyer sees: on sale, or shown as sold out by the owner."""
    stmt = select(PremiumOffer).where(PremiumOffer.status.in_(LISTED))
    return list(
        (await session.scalars(stmt.order_by(PremiumOffer.position, PremiumOffer.id))).all()
    )


async def counts(session: AsyncSession, offer_id: int | None = None) -> dict[str, int]:
    """How many copies are in each state, of one offer or of all."""
    stmt = select(PremiumPurchase.status, func.count()).group_by(PremiumPurchase.status)
    if offer_id is not None:
        stmt = stmt.where(PremiumPurchase.offer_id == offer_id)
    return {status: int(n) for status, n in await session.execute(stmt)}


async def entries(
    session: AsyncSession, statuses: tuple[str, ...], offer_id: int | None, limit: int
) -> list[Entry]:
    """The newest copies in the given states, with who bought them."""
    stmt = (
        select(PremiumPurchase, PremiumOffer.name, User, Invoice)
        .join(PremiumOffer, PremiumOffer.id == PremiumPurchase.offer_id)
        .join(User, User.id == PremiumPurchase.user_id)
        .outerjoin(Invoice, Invoice.id == PremiumPurchase.invoice_id)
        .where(PremiumPurchase.status.in_(statuses))
        .order_by(PremiumPurchase.id.desc())
        .limit(limit)
    )
    if offer_id is not None:
        stmt = stmt.where(PremiumPurchase.offer_id == offer_id)
    return [
        Entry(
            purchase.id,
            purchase.offer_id,
            name,
            purchase.status,
            user.id,
            user.username,
            user.first_name,
            invoice.method if invoice else "",
            invoice.stars if invoice else 0,
            invoice.cents if invoice else 0,
            purchase.created_at,
        )
        for purchase, name, user, invoice in await session.execute(stmt)
    ]
