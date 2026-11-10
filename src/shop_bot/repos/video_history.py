"""Keep receipt history whenever any delivery of the same asset may have reached its buyer."""

from sqlalchemy import or_, select
from sqlalchemy.sql.selectable import Exists

from shop_bot.db.models.shop import Order
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.videos import VideoIssue

UNKNOWN_OUTCOME = "Неизвестный результат Telegram: "


def received():
    """History includes delivered orders, individual sends, and manually issued videos."""
    delivered_order = (
        select(Order.id)
        .where(
            Order.id == VideoIssue.order_id,
            Order.status.in_(("delivered", "done")),
        )
        .exists()
    )
    sent_video = (
        select(VideoDelivery.id)
        .where(
            VideoDelivery.order_id == VideoIssue.order_id,
            VideoDelivery.link_id == VideoIssue.link_id,
            VideoDelivery.status == "sent",
        )
        .correlate(VideoIssue)
        .exists()
    )
    return or_(VideoIssue.order_id.is_(None), delivered_order, sent_video)


def retained(exclude_id: int = 0) -> Exists:
    return (
        select(VideoDelivery.id)
        .where(
            VideoDelivery.order_id == VideoIssue.order_id,
            VideoDelivery.link_id == VideoIssue.link_id,
            VideoDelivery.id != exclude_id,
            or_(
                VideoDelivery.status.in_(("sent", "sending", "uncertain")),
                VideoDelivery.last_error.startswith(UNKNOWN_OUTCOME),
            ),
        )
        .exists()
    )
