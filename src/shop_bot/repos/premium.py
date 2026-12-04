from datetime import datetime

from sqlalchemy import func, select, update
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.premium import PremiumOffer, PremiumPurchase
from shop_bot.db.models.videos import VideoIssue
from shop_bot.repos import premium_stock as stock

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

    async def left(self, offer: PremiumOffer, now: datetime) -> int:
        return await stock.left(self.session, offer, now)

    async def claim(
        self,
        offer_id: int,
        user_id: int,
        invoice_id: int,
        *,
        status: str,
        expires_at: datetime | None,
        now: datetime,
        on_sale: bool,
    ) -> bool:
        return await stock.claim(
            self.session,
            offer_id,
            user_id,
            invoice_id,
            status=status,
            expires_at=expires_at,
            now=now,
            on_sale=on_sale,
        )

    async def release_expired(self, now: datetime) -> int:
        return await stock.release_expired(self.session, now)

    async def give_back(self, invoice_id: int) -> str | None:
        return await stock.give_back(self.session, invoice_id)

    async def mark_refund_due(
        self, offer_id: int, user_id: int, invoice_id: int
    ) -> PremiumPurchase:
        return await stock.mark_refund_due(self.session, offer_id, user_id, invoice_id)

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
