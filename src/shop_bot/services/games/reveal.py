"""Persist the animation deadline so dispatch cannot reveal a prize early after restart."""

from datetime import datetime, timedelta

from shop_bot.repos.uow import Uow
from shop_bot.services.games.hold import waiting
from shop_bot.services.lifetime import utc_now

REVEAL_WAIT = 30.0


def deadline() -> datetime:
    return utc_now() + timedelta(seconds=REVEAL_WAIT)


async def release(uow: Uow, user_id: int, order_id: int) -> None:
    """The page has shown the prize: its videos may go out. A deck waiting for the player's
    choice (hold.py) does not: it goes out when the choice is made or the time is up. Nor do the
    videos only offered to the player (sale.py, chest_rest.py): their order belongs to no play and
    is "pending" until bought."""
    order = await uow.orders.get(order_id)
    if order is None or order.user_id != user_id or order.source != "game":
        return
    now = utc_now()
    play = await uow.games.play_of_order(order_id)
    shown = order.status != "pending" if play is None else not waiting(play, now)
    if shown:
        await uow.deliveries.release(order_id, now)
        await uow.commit()
