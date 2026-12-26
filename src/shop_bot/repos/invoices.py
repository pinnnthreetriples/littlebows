from datetime import datetime

from sqlalchemy import and_, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.invoices import CRYPTO_METHODS, Invoice
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.repos.invoice_places import Asked, asked
from shop_bot.repos.span import Span
from shop_bot.repos.stats import refunded

# Money that really arrives is honoured even on an invoice that expired or was cancelled.
PAYABLE = ("pending", "expired", "cancelled")
# What the CryptoBot poller still asks about; "expired" is terminal. A CryptoBot invoice is
# "cancelled" while it is not deleted at the provider (it can still be paid); once the provider
# has deleted it, it is "expired".
POLLED = ("pending", "cancelled")


class InvoiceRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def add(self, invoice: Invoice) -> Invoice:
        self.session.add(invoice)
        await self.session.flush()
        return invoice

    async def asked(self, span: Span) -> list[Asked]:
        """invoice_places.asked."""
        return await asked(self.session, span)

    async def get(self, invoice_id: int) -> Invoice | None:
        return await self.session.get(Invoice, invoice_id)

    async def by_charge(self, charge_id: str) -> Invoice | None:
        stmt = select(Invoice).where(Invoice.stars_charge_id == charge_id)
        return await self.session.scalar(stmt)

    async def open_for(self, user_id: int) -> list[Invoice]:
        """The user's unpaid invoices, newest first."""
        stmt = (
            select(Invoice)
            .where(Invoice.user_id == user_id, Invoice.status == "pending")
            .order_by(Invoice.id.desc())
        )
        return list((await self.session.scalars(stmt)).all())

    async def bought_tries(self, user_id: int, before: int | None, limit: int) -> list[Invoice]:
        """The tries the player bought and got (not the refunded ones: they were taken back), older than the
        invoice `before`, newest first."""
        stmt = select(Invoice).where(
            Invoice.user_id == user_id,
            Invoice.status == "delivered",
            Invoice.kind == "game_tries",
            ~refunded(),
        )
        if before is not None:
            stmt = stmt.where(Invoice.id < before)
        return list(await self.session.scalars(stmt.order_by(Invoice.id.desc()).limit(limit)))

    async def settled(self, user_id: int, kinds: tuple[str, ...], limit: int) -> list[int]:
        """The user's last invoices for `kinds` that are paid, their goods given; newest first."""
        stmt = select(Invoice.id).where(
            Invoice.user_id == user_id, Invoice.status == "delivered", Invoice.kind.in_(kinds)
        )
        return list(await self.session.scalars(stmt.order_by(Invoice.id.desc()).limit(limit)))

    async def last_stars_deadline(self) -> datetime | None:
        """When the last unpaid Stars invoice ends: until then it can still be paid."""
        stmt = select(func.max(Invoice.expires_at)).where(
            Invoice.method == "stars", Invoice.status == "pending"
        )
        return await self.session.scalar(stmt)

    async def live_with_promo(self, user_id: int, code: str) -> list[Invoice]:
        """The user's invoices with `code` that can still be paid at a discount: unpaid ones, and
        cancelled crypto ones (cancelled means "not deleted at the provider yet", so a payment
        may still arrive; a cancelled Stars invoice is refused at pre-checkout)."""
        live = or_(
            Invoice.status == "pending",
            and_(Invoice.status == "cancelled", Invoice.method.in_(CRYPTO_METHODS)),
        )
        stmt = select(Invoice).where(Invoice.user_id == user_id, Invoice.promo_code == code, live)
        return list((await self.session.scalars(stmt.order_by(Invoice.id))).all())

    async def pending_crypto(self) -> list[Invoice]:
        stmt = select(Invoice).where(
            Invoice.method.in_(CRYPTO_METHODS),
            Invoice.status.in_(POLLED),
            Invoice.external_id.is_not(None),
        )
        return list((await self.session.scalars(stmt)).all())

    async def paid_undelivered(self) -> list[Invoice]:
        """Paid, goods not given yet (a failed delivery, a restart in between), oldest first."""
        stmt = select(Invoice).where(Invoice.status == "paid").order_by(Invoice.id)
        return list((await self.session.scalars(stmt)).all())

    async def unannounced(self, since: datetime) -> list[Invoice]:
        """Delivered and not refunded, but the buyer's message may not have gone out; recent ones
        only."""
        stmt = select(Invoice).where(
            ~refunded(),
            Invoice.status.in_(("delivered", "delivering")),
            Invoice.notified_at.is_(None),
            or_(
                Invoice.delivered_at >= since,
                select(VideoDelivery.id)
                .where(
                    VideoDelivery.order_id == Invoice.order_id,
                )
                .exists(),
            ),
        )
        return list((await self.session.scalars(stmt.order_by(Invoice.id))).all())

    async def is_refunded(self, invoice_id: int) -> bool:
        """Telegram took its stars back, before the goods were given or after."""
        stmt = select(Invoice.id).where(
            Invoice.id == invoice_id, or_(Invoice.status == "refunded", refunded())
        )
        return await self.session.scalar(stmt) is not None

    async def expire(self, invoice_id: int) -> None:
        """Only an unpaid invoice expires: a payment settled meanwhile must stay paid."""
        stmt = update(Invoice).where(Invoice.id == invoice_id, Invoice.status.in_(POLLED))
        await self.session.execute(stmt.values(status="expired"))

    async def expire_stars(self, now: datetime) -> None:
        """Stars invoices past their lifetime: pre-checkout refuses them from then on, a payment
        already on its way is still settled (expired is payable)."""
        stmt = update(Invoice).where(
            Invoice.method == "stars", Invoice.status == "pending", Invoice.expires_at < now
        )
        await self.session.execute(stmt.values(status="expired"))

    async def release(self, invoice_id: int) -> None:
        """The buyer left an unpaid invoice for a newer one; a payment settled meanwhile stays."""
        stmt = update(Invoice).where(Invoice.id == invoice_id, Invoice.status == "pending")
        await self.session.execute(stmt.values(status="cancelled"))

    async def close_rivals(self, user_id: int, offer_id: int, keep: int) -> None:
        """The buyer's other unpaid invoices for the premium offer are closed: one copy, one
        invoice."""
        stmt = update(Invoice).where(
            Invoice.user_id == user_id,
            Invoice.kind == "premium",
            Invoice.item == offer_id,
            Invoice.id != keep,
            Invoice.status == "pending",
        )
        await self.session.execute(stmt.values(status="cancelled"))

    async def videos_sent(self, order_id: int) -> None:
        """Every video of the order reached the buyer: its invoice is delivered."""
        stmt = update(Invoice).where(Invoice.order_id == order_id, Invoice.status == "delivering")
        await self.session.execute(stmt.values(status="delivered", delivered_at=func.now()))

    async def claim(self, invoice_id: int, allowed: tuple[str, ...], **values: object) -> bool:
        """Moves the row out of an `allowed` status in one statement: True for exactly one caller,
        in any process."""
        stmt = update(Invoice).where(Invoice.id == invoice_id, Invoice.status.in_(allowed))
        result = await self.session.execute(stmt.values(**values))
        return bool(getattr(result, "rowcount", 0) == 1)

    async def mark_announced(self, invoice_id: int, now: datetime) -> None:
        stmt = update(Invoice).where(Invoice.id == invoice_id, Invoice.notified_at.is_(None))
        await self.session.execute(stmt.values(notified_at=now))
