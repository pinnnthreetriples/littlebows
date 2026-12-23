from datetime import datetime

from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.premium import PremiumOffer, PremiumPurchase
from shop_bot.db.models.shop import Order
from shop_bot.db.models.videos import VideoIssue, VideoLink
from shop_bot.repos import premium_alerts as alerts
from shop_bot.repos import premium_lists as lists
from shop_bot.repos import premium_stock as stock
from shop_bot.repos.premium_alerts import Alert
from shop_bot.repos.premium_stock import Claim
from shop_bot.repos.span import others
from shop_bot.repos.video_roles import premium

OPEN_INVOICES = ("pending",)


class PremiumRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get(self, offer_id: int) -> PremiumOffer | None:
        return await self.session.get(PremiumOffer, offer_id)

    async def by_link(self, link_id: int) -> PremiumOffer | None:
        return await self.session.scalar(
            select(PremiumOffer).where(PremiumOffer.link_id == link_id)
        )

    async def all(self) -> list[PremiumOffer]:
        stmt = select(PremiumOffer).order_by(PremiumOffer.position, PremiumOffer.id)
        return list((await self.session.scalars(stmt)).all())

    async def add_draft(self, link_id: int, **values: object) -> bool:
        """The draft offer of a premium video; False when the video already has an offer (a
        repost or an edit of its post changes nothing)."""
        last = await self.session.scalar(select(func.max(PremiumOffer.position)))
        statement = insert(PremiumOffer).values(
            link_id=link_id, status="draft", position=(last or 0) + 1, **values
        )
        result = await self.session.execute(
            statement.on_conflict_do_nothing(index_elements=["link_id"])
        )
        return bool(getattr(result, "rowcount", 0) == 1)

    async def links_without_offer(self) -> list[VideoLink]:
        """The active premium videos that have no offer yet (a channel was connected over videos
        that were ordinary before, or a draft failed to be made)."""
        stmt = (
            select(VideoLink)
            .outerjoin(PremiumOffer, PremiumOffer.link_id == VideoLink.id)
            .where(premium(), VideoLink.active.is_(True), PremiumOffer.id.is_(None))
            .order_by(VideoLink.id)
        )
        return list((await self.session.scalars(stmt)).all())

    async def sold_count(self, offer_id: int) -> int:
        return await stock.sold_count(self.session, offer_id)

    async def left(self, offer: PremiumOffer, now: datetime) -> int:
        return await stock.left(self.session, offer, now)

    async def committed(self, offer_id: int, now: datetime) -> int:
        return await stock.committed(self.session, offer_id, now)

    async def restock(self, offer_id: int, total: int, now: datetime) -> bool:
        return await stock.restock(self.session, offer_id, total, now)

    async def add_copies(self, offer_id: int, more: int, limit: int) -> bool:
        return await stock.add_copies(self.session, offer_id, more, limit)

    async def listed(self) -> list[PremiumOffer]:
        return await lists.listed(self.session)

    async def counts(self, offer_id: int | None = None) -> dict[str, int]:
        return await lists.counts(self.session, offer_id)

    async def entries(
        self, statuses: tuple[str, ...], offer_id: int | None = None, limit: int = 20
    ) -> list[lists.Entry]:
        return await lists.entries(self.session, statuses, offer_id, limit)

    async def claim(self, wanted: Claim) -> bool:
        return await stock.claim(self.session, wanted)

    async def release_expired(self, now: datetime) -> int:
        return await stock.release_expired(self.session, now)

    async def expired_holds(self, user_id: int, now: datetime) -> int:
        return await stock.expired_holds(self.session, user_id, now)

    async def give_back(self, invoice_id: int) -> str | None:
        return await stock.give_back(self.session, invoice_id)

    async def mark_refund_due(
        self, offer_id: int, user_id: int, invoice_id: int
    ) -> PremiumPurchase:
        return await stock.mark_refund_due(self.session, offer_id, user_id, invoice_id)

    async def alerts_due(self, now: datetime) -> list[Alert]:
        return await alerts.due(self.session, now)

    async def strikers(self, now: datetime, strikes: int) -> list[alerts.Striker]:
        return await alerts.strikers(self.session, now, strikes)

    async def mark_alerted(self, purchase_ids: list[int], now: datetime) -> None:
        await alerts.mark_alerted(self.session, purchase_ids, now)

    async def mark_handled(self, purchase_id: int) -> bool:
        return await alerts.mark_handled(self.session, purchase_id)

    async def sold(self, without: frozenset[int] = frozenset()) -> tuple[int, int]:
        """(copies sold, their revenue in cents): the paid orders of premium videos, those of
        `without` left out."""
        stmt = select(func.count(), func.coalesce(func.sum(Order.total_cents), 0)).where(
            Order.source == "premium",
            Order.status != "cancelled",
            *others(Order.user_id, without),
        )
        copies, revenue = (await self.session.execute(stmt)).one()
        return int(copies), int(revenue)

    async def undeliver(self, invoice_id: int, order: Order) -> None:
        """The video could not be queued: the order is void and the copy is owed back. The row
        keeps the void order: that is how "could not be given" differs from "no copy left"."""
        await self.session.execute(delete(VideoIssue).where(VideoIssue.order_id == order.id))
        order.status = "cancelled"
        await self.session.execute(
            update(PremiumPurchase)
            .where(PremiumPurchase.invoice_id == invoice_id)
            .values(status="refund_due", expires_at=None)
        )

    async def settle_owed(self, invoice_id: int) -> bool:
        """Telegram took the stars of a copy that was owed back: nothing is left to return."""
        result = await self.session.execute(
            update(PremiumPurchase)
            .where(PremiumPurchase.invoice_id == invoice_id, PremiumPurchase.status == "refund_due")
            .values(status="refunded")
        )
        return bool(getattr(result, "rowcount", 0) == 1)

    async def purchase_of(self, invoice_id: int) -> PremiumPurchase | None:
        stmt = select(PremiumPurchase).where(PremiumPurchase.invoice_id == invoice_id)
        return await self.session.scalar(stmt.execution_options(populate_existing=True))

    async def copy_of(self, offer_id: int, user_id: int) -> PremiumPurchase | None:
        """The buyer's held or sold copy of the offer."""
        stmt = select(PremiumPurchase).where(
            PremiumPurchase.offer_id == offer_id,
            PremiumPurchase.user_id == user_id,
            PremiumPurchase.status.in_((stock.HELD, stock.SOLD)),
        )
        return await self.session.scalar(stmt.execution_options(populate_existing=True))

    async def owns(self, offer: PremiumOffer, user_id: int) -> bool:
        """The buyer has the video of the offer: a sold copy, or the file from the ordinary
        archive before it became premium."""
        sold = select(PremiumPurchase.id).where(
            PremiumPurchase.offer_id == offer.id,
            PremiumPurchase.user_id == user_id,
            PremiumPurchase.status == stock.SOLD,
        )
        issued = select(VideoIssue.id).where(
            VideoIssue.user_id == user_id, VideoIssue.link_id == offer.link_id
        )
        return bool(await self.session.scalar(select(sold.exists() | issued.exists())))

    async def close_rivals(self, user_id: int, offer_id: int, keep: int) -> None:
        """The buyer's other unpaid invoices for the offer are closed: one copy, one invoice."""
        await self.session.execute(
            update(Invoice)
            .where(
                Invoice.user_id == user_id,
                Invoice.kind == "premium",
                Invoice.item == offer_id,
                Invoice.id != keep,
                Invoice.status.in_(OPEN_INVOICES),
            )
            .values(status="cancelled")
        )
