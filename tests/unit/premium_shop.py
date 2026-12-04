"""Pieces of the premium purchase tests: an offer on sale, buyers, invoices, holds and payments."""

from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.premium import PremiumOffer, PremiumPurchase
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.services.fulfil import deliver, mark_paid
from shop_bot.services.lifetime import expiry, utc_now
from shop_bot.services.premium_hold import reserve

POST = "https://t.me/c/3333333333/{}"


async def offer(
    maker: async_sessionmaker,
    *,
    number: int = 7,
    stock: int = 1,
    status: str = "on_sale",
    stars: int = 160,
    cents: int = 200,
) -> int:
    """A premium video with its offer; the id of the offer."""
    async with maker() as session:
        link = VideoLink(
            url=POST.format(number),
            channel_role="premium",
            file_id=f"file-{number}",
            file_unique_id=f"unique-{number}",
            media_kind="video",
        )
        session.add(link)
        await session.flush()
        row = PremiumOffer(
            link_id=link.id,
            name=f"Эксклюзив {number}",
            price_stars=stars,
            price_cents=cents,
            stock_total=stock,
            status=status,
        )
        session.add(row)
        await session.commit()
        return row.id


async def known(maker: async_sessionmaker, *user_ids: int) -> None:
    async with maker() as session:
        uow = Uow(session)
        for user_id in user_ids:
            await uow.users.touch(user_id, None, f"Buyer {user_id}", None)
        await uow.commit()


async def invoice(
    maker: async_sessionmaker,
    user_id: int,
    offer_id: int,
    *,
    method: str = "stars",
    status: str = "pending",
    minutes: int = 60,
    stars: int = 160,
    cents: int = 200,
) -> int:
    """An invoice for the offer as `open_invoice` makes it."""
    await known(maker, user_id)
    async with maker() as session:
        uow = Uow(session)
        row = Invoice(
            user_id=user_id,
            kind="premium",
            item=offer_id,
            method=method,
            status=status,
            cents=cents,
            stars=stars,
            expires_at=expiry(minutes),
        )
        await uow.invoices.add(row)
        await uow.commit()
        return row.id


async def invoices_for(maker: async_sessionmaker, offer_id: int, *user_ids: int, **kw) -> list[int]:
    """One invoice per user id, in order (a user id may repeat for a second invoice)."""
    return [await invoice(maker, user_id, offer_id, **kw) for user_id in user_ids]


async def hold(maker: async_sessionmaker, invoice_id: int) -> str | None:
    """The hold of an invoice as the pre-checkout or `open_invoice` takes it: None when held."""
    async with maker() as session:
        uow = Uow(session)
        found = await uow.invoices.get(invoice_id)
        assert found is not None
        return await reserve(uow, found)


async def pay(maker: async_sessionmaker, invoice_id: int) -> Invoice | None:
    """The money arrives and the goods are given: the invoice when this call gave them."""
    async with maker() as session:
        uow = Uow(session)
        assert await mark_paid(uow, invoice_id)
        await uow.commit()
    async with maker() as session:
        return await deliver(Uow(session), invoice_id)


async def purchases(maker: async_sessionmaker, offer_id: int) -> list[tuple[int, str]]:
    async with maker() as session:
        stmt = select(PremiumPurchase).where(PremiumPurchase.offer_id == offer_id)
        rows = await session.scalars(stmt.order_by(PremiumPurchase.id))
        return [(row.user_id, row.status) for row in rows]


async def expire_holds(maker: async_sessionmaker) -> None:
    """Every hold ended a minute ago (the job has not released it yet)."""
    async with maker() as session:
        for row in await session.scalars(select(PremiumPurchase)):
            if row.status == "held":
                row.expires_at = utc_now() - timedelta(minutes=1)
        await session.commit()
