"""An archive whose preview worker has finished processing the test videos."""

import secrets

from sqlalchemy import select

from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow


async def ready(uow: Uow) -> None:
    await uow.flush()
    missing = select(VideoLink.id).where(VideoLink.id.not_in(select(VideoPeek.link_id)))
    uow.session.add_all(
        VideoPeek(link_id=i, state="ready", token=secrets.token_urlsafe(16))
        for i in await uow.session.scalars(missing)
    )
    await uow.flush()


async def stock(uow: Uow, urls: list[str]) -> int:
    added = await uow.videos.add_links(urls)
    await ready(uow)
    return added


async def delivered(maker, user_id: int) -> None:
    """Complete previous sends before a test starts a new round of the same videos."""
    from sqlalchemy import update

    from shop_bot.db.models.shop import Order
    from shop_bot.db.models.video_delivery import VideoDelivery

    async with maker() as session:
        orders = select(Order.id).where(Order.user_id == user_id, Order.status == "delivering")
        await session.execute(
            update(VideoDelivery).where(VideoDelivery.order_id.in_(orders)).values(status="sent")
        )
        await session.execute(update(Order).where(Order.id.in_(orders)).values(status="delivered"))
        await session.commit()
