from datetime import datetime, timedelta

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.invoices import Invoice
from shop_bot.repos.uow import Uow
from shop_bot.services.fulfil import deliver

LINK = "https://mega.nz/file/video1#key"


async def buy_video(maker: async_sessionmaker, user_id: int) -> int:
    """Buys one $1 video of a one-video archive through the common payment flow (a paid invoice,
    delivered). Returns the order id; the video's link is LINK."""
    async with maker() as session:
        uow = Uow(session)
        await uow.videos.add_links([LINK])
        if await uow.users.get(user_id) is None:
            await uow.users.touch(user_id, None, "Тест", None)
        invoice = Invoice(
            user_id=user_id,
            kind="video",
            item=1,
            method="stars",
            status="paid",
            cents=100,
            stars=80,
            expires_at=datetime.now() + timedelta(hours=1),
        )
        await uow.invoices.add(invoice)
        await uow.commit()
        done = await deliver(uow, invoice.id)
        assert done is not None and done.order_id is not None
        return done.order_id
