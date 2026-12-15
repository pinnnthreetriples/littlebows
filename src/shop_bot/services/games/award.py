"""The videos a play gives: an order of the player's, its issues and its place in the queue."""

from datetime import datetime

from shop_bot.db.models.shop import Order, User
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games.reveal import deadline
from shop_bot.services.i18n import t
from shop_bot.services.video_starter import pick, pick_gift
from shop_bot.services.videos import order_name

SOURCE = "game"


def sold_out() -> Notice:
    return Notice(t("Призы закончились. Загляните позже."))


async def give_videos(
    uow: Uow,
    user: User,
    videos: int,
    gift: bool = False,
    hold_until: datetime | None = None,
    chosen: list[VideoLink] | None = None,
) -> tuple[Order | None, int | None]:
    """The order with the videos the player gets (None for an empty prize) and its first video. A
    `gift` (the scenario's video) starts with a 🎁 video of the beginners' archive (pick_gift).
    The videos go to the chat once the page has shown the prize; a deck (`hold_until`) waits for
    the player's choice instead, and its queue rows not before that time (deck.py). A held order is
    not the player's until it is released, so no history counts it as received
    (video_history.received): enqueue makes it "delivering" when it queues videos; when it queues
    none (plain links of a buyer with no starter plan) it is made "pending" here. `chosen`: these
    videos, already picked (the newbie's chests), instead of `videos` new ones."""
    if not chosen and videos <= 0:
        return None, None
    links = chosen or await (
        pick_gift(uow, user.id, videos) if gift else pick(uow, user.id, videos)
    )
    videos = len(chosen) if chosen else videos
    if len(links) < videos:
        raise sold_out()
    order = await uow.orders.add(
        Order(
            user_id=user.id,
            product_name=order_name(videos),
            price_cents=0,
            discount_cents=0,
            total_cents=0,
            status="delivered",
            content="\n".join(link.url for link in links),
            source=SOURCE,
        )
    )
    await uow.videos.issue(user.id, order.id, links)
    await uow.deliveries.enqueue(order, not_before=hold_until or deadline())
    if hold_until is not None and order.status == "delivered":
        order.status = "pending"  # nothing queued: "delivered" would count it as received
    return order, links[0].id
