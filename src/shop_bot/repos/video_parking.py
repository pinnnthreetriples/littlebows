"""A buyer who blocked the bot cannot be sent anything: their videos wait, without retries, until
`users.blocked` is cleared (an update from them, /start, or Telegram saying they came back)."""

from sqlalchemy import select
from sqlalchemy.sql.selectable import Exists

from shop_bot.db.models.shop import Order, User
from shop_bot.db.models.video_delivery import VideoDelivery


def parked() -> Exists:
    return (
        select(Order.id)
        .join(User, User.id == Order.user_id)
        .where(Order.id == VideoDelivery.order_id, User.blocked.is_(True))
        .correlate(VideoDelivery)
        .exists()
    )
