"""The copies of premium offers. One statement holds, sells or returns a copy.

SQLite lets one writer at a time in, so a single INSERT ... SELECT whose condition counts the taken
copies cannot sell a copy twice, whichever process runs it. The count is "sold" rows plus the holds
that have not expired; a hold that has expired but was not released yet is already free. A buyer
holds one live copy of an offer (the partial unique index): a claim of theirs takes over their own
hold only when it has expired (or when the money came), so a live hold is never extended and one
account cannot keep a copy for ever without paying; the count leaves their own hold out."""

from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import (
    ColumnElement,
    DateTime,
    and_,
    exists,
    func,
    literal,
    null,
    or_,
    select,
    update,
)
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from shop_bot.db.models.premium import PremiumOffer, PremiumPurchase

HELD, SOLD, EXPIRED = "held", "sold", "expired"


def taken(offer_id: int, now: datetime, *, except_user: int | None = None):
    """The copies of the offer that are sold or held right now, optionally without the hold of
    one buyer."""
    hold = and_(PremiumPurchase.status == HELD, PremiumPurchase.expires_at > now)
    if except_user is not None:
        hold = and_(hold, PremiumPurchase.user_id != except_user)
    return (
        select(func.count())
        .select_from(PremiumPurchase)
        .where(PremiumPurchase.offer_id == offer_id, or_(PremiumPurchase.status == SOLD, hold))
        .scalar_subquery()
    )


async def sold_count(session: AsyncSession, offer_id: int) -> int:
    """The copies of the offer that were paid for and given (holds do not count)."""
    stmt = select(func.count()).select_from(PremiumPurchase)
    stmt = stmt.where(PremiumPurchase.offer_id == offer_id, PremiumPurchase.status == SOLD)
    return int(await session.scalar(stmt) or 0)


async def left(session: AsyncSession, offer: PremiumOffer, now: datetime) -> int:
    """How many copies can still be bought: the edition minus the sold and the held ones."""
    return max(0, offer.stock_total - int(await session.scalar(select(taken(offer.id, now))) or 0))


@dataclass(frozen=True)
class Claim:
    """One copy of an offer for a buyer and an invoice, as "held" (until `expires_at`) or "sold".
    `on_sale`: the offer must be on sale (a hold: yes, a payment that already came: no)."""

    offer_id: int
    user_id: int
    invoice_id: int
    status: str
    expires_at: datetime | None
    now: datetime
    on_sale: bool


async def claim(session: AsyncSession, wanted: Claim) -> bool:
    """False when no copy is left, the buyer already has a sold copy or a live hold, or the offer
    is not on sale though `on_sale` is asked for. The buyer's own expired hold is taken over, and
    their live one by the payment ("sold").

    The caller runs it as the first statement of a fresh transaction: it takes the write lock."""
    offer_id, user_id, invoice_id = wanted.offer_id, wanted.user_id, wanted.invoice_id
    status, expires_at, now, on_sale = wanted.status, wanted.expires_at, wanted.now, wanted.on_sale
    stock = PremiumOffer.stock_total > taken(offer_id, now, except_user=user_id)
    offer = select(PremiumOffer.id).where(PremiumOffer.id == offer_id, stock)
    if on_sale:
        offer = offer.where(PremiumOffer.status == "on_sale")
    values = select(
        literal(offer_id),
        literal(user_id),
        literal(invoice_id),
        literal(status),
        literal(expires_at, DateTime()) if expires_at is not None else null(),
        literal(now, DateTime()),
    ).where(exists(offer))
    columns = ("offer_id", "user_id", "invoice_id", "status", "expires_at", "created_at")
    insertion = insert(PremiumPurchase).from_select(columns, values)
    result = await session.execute(
        insertion.on_conflict_do_update(
            index_elements=["offer_id", "user_id"],
            index_where=PremiumPurchase.status.in_((HELD, SOLD)),
            set_={
                "invoice_id": insertion.excluded.invoice_id,
                "status": insertion.excluded.status,
                "expires_at": insertion.excluded.expires_at,
            },
            where=and_(
                PremiumPurchase.status == HELD,
                or_(
                    PremiumPurchase.expires_at.is_(None),
                    PremiumPurchase.expires_at <= now,
                    insertion.excluded.status == SOLD,
                ),
            ),
        )
    )
    return bool(getattr(result, "rowcount", 0) == 1)


async def expired_holds(session: AsyncSession, user_id: int, now: datetime) -> int:
    """How many of the buyer's holds ended unpaid in the last day."""
    return int(
        await session.scalar(
            select(func.count())
            .select_from(PremiumPurchase)
            .where(
                PremiumPurchase.user_id == user_id,
                PremiumPurchase.status == EXPIRED,
                PremiumPurchase.expires_at <= now,
                PremiumPurchase.expires_at > now - timedelta(days=1),
            )
        )
        or 0
    )


async def release_expired(session: AsyncSession, now: datetime) -> int:
    """The holds that ended unpaid become free copies (and strikes); they forget their invoice."""
    result = await session.execute(
        update(PremiumPurchase)
        .where(PremiumPurchase.status == HELD, PremiumPurchase.expires_at <= now)
        .values(status=EXPIRED, invoice_id=None)
    )
    return int(getattr(result, "rowcount", 0) or 0)


async def _give_up(session: AsyncSession, copies: ColumnElement[bool]) -> bool:
    """The holds among `copies` are free copies again and forget their invoices."""
    result = await session.execute(
        update(PremiumPurchase)
        .where(copies, PremiumPurchase.status == HELD)
        .values(status="released", invoice_id=None)
    )
    return bool(getattr(result, "rowcount", 0))


async def give_back(session: AsyncSession, invoice_id: int) -> str | None:
    """The copy of an invoice goes back to the offer: a hold is released, a sold copy is
    refunded (Telegram took the stars back before the video was given). The new status, or None
    when the invoice holds no copy."""
    mine = PremiumPurchase.invoice_id == invoice_id
    if await _give_up(session, mine):
        return "released"
    refunded = await session.execute(
        update(PremiumPurchase)
        .where(mine, PremiumPurchase.status == SOLD)
        .values(status="refunded")
    )
    return "refunded" if getattr(refunded, "rowcount", 0) else None


async def mark_refund_due(
    session: AsyncSession, offer_id: int, user_id: int, invoice_id: int
) -> PremiumPurchase:
    """Paid, but no copy is left: the row the admins return the money against. A hold the
    invoice still has (it expired and the copy was taken) turns into it."""
    row = await session.scalar(
        select(PremiumPurchase).where(PremiumPurchase.invoice_id == invoice_id)
    )
    if row is None:
        row = PremiumPurchase(offer_id=offer_id, user_id=user_id, invoice_id=invoice_id)
        session.add(row)
    row.status, row.expires_at = "refund_due", None
    await session.flush()
    return row


def _shared(owner: int, other: int, *others: str) -> ColumnElement[bool]:
    """The copies of `owner` whose offer `other` has a copy of too, in one of the states `others`."""
    copy = aliased(PremiumPurchase)
    offers = select(copy.offer_id).where(copy.user_id == other, copy.status.in_(others))
    return and_(PremiumPurchase.user_id == owner, PremiumPurchase.offer_id.in_(offers))


async def settle_guest(session: AsyncSession, guest_id: int, user_id: int) -> None:
    """Before the guest's copies become the account's (`merge` in services/web_guests.py, under the
    write lock it took first): of an offer both have a live copy of, one stays. A paid copy stays
    over a hold, else the account's own does.

    Two paid ones are a buyer who paid twice: the guest's is owed back. It leaves its order, which
    was given: "refund_due" with an order means a void one (PremiumRepo.undeliver). The admins hear
    of it as of a new one, though they were told of the sale."""
    await session.execute(
        update(PremiumPurchase)
        .where(_shared(guest_id, user_id, SOLD), PremiumPurchase.status == SOLD)
        .values(status="refund_due", order_id=None, alerted_at=None)
    )
    await _give_up(session, _shared(user_id, guest_id, SOLD))
    await _give_up(session, _shared(guest_id, user_id, HELD, SOLD))


async def committed(session: AsyncSession, offer_id: int, now: datetime) -> int:
    """The copies of the offer that are sold or held right now."""
    return int(await session.scalar(select(taken(offer_id, now))) or 0)


async def restock(session: AsyncSession, offer_id: int, total: int, now: datetime) -> bool:
    """Sets the edition to `total` copies, never below what is sold or held; one statement, so a
    copy bought a moment ago cannot slip under the new number."""
    result = await session.execute(
        update(PremiumOffer)
        .where(PremiumOffer.id == offer_id, taken(offer_id, now) <= total)
        .values(stock_total=total)
    )
    return bool(getattr(result, "rowcount", 0) == 1)


async def add_copies(session: AsyncSession, offer_id: int, more: int, limit: int) -> bool:
    """Adds `more` copies to the edition (atomically: a copy sold meanwhile is not lost), up to
    `limit` in all."""
    result = await session.execute(
        update(PremiumOffer)
        .where(PremiumOffer.id == offer_id, PremiumOffer.stock_total + more <= limit)
        .values(stock_total=PremiumOffer.stock_total + more)
    )
    return bool(getattr(result, "rowcount", 0) == 1)
