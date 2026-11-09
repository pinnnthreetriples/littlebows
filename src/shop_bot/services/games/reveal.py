"""Persist the animation deadline so dispatch cannot reveal a prize early after restart."""

from datetime import datetime, timedelta

from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now

REVEAL_WAIT = 30.0


def deadline() -> datetime:
    return utc_now() + timedelta(seconds=REVEAL_WAIT)


async def release(uow: Uow, user_id: int, order_id: int) -> None:
    order = await uow.orders.get(order_id)
    if order is not None and order.user_id == user_id and order.source == "game":
        await uow.deliveries.release(order_id, utc_now())
        await uow.commit()
