"""Keep a starter buyer's Telegram messages in purchase and slot order across workers."""

from sqlalchemy import case, select
from sqlalchemy.orm import aliased

from shop_bot.db.models.shop import Order
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.video_starter import VideoStarterItem


def blocked():
    owner = (
        select(Order.user_id)
        .where(Order.id == VideoDelivery.order_id)
        .correlate(VideoDelivery)
        .scalar_subquery()
    )
    ordered = select(VideoStarterItem.user_id).where(VideoStarterItem.user_id == owner).exists()
    earlier = aliased(VideoDelivery)
    purchase = aliased(Order)
    unfinished = (
        select(earlier.id)
        .join(purchase, purchase.id == earlier.order_id)
        .where(
            purchase.user_id == owner,
            purchase.status != "cancelled",
            earlier.id < VideoDelivery.id,
            earlier.status.not_in(("sent", "cancelled")),
        )
        .correlate(VideoDelivery)
        .exists()
    )
    # CASE keeps the predecessor scan out of the common path for ordinary buyers.
    return case((ordered, unfinished), else_=False)
