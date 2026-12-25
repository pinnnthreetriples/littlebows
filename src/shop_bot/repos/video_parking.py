"""A buyer who blocked the bot cannot be sent anything: their videos wait, without retries, until
`users.blocked` is cleared (an update from them, /start, or Telegram saying they came back). The
videos a banned player won and has not chosen about wait too, until he is let back; what he bought
is still sent."""

from functools import cache

from sqlalchemy import and_, or_, select
from sqlalchemy.sql.selectable import Exists

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import Order, User
from shop_bot.db.models.video_delivery import VideoDelivery


@cache  # the same condition for every claim: SQLAlchemy takes longer to build it than to run it
def parked() -> Exists:
    # by `deck_sold` and `held_at`, as in video_chests.py: only the few plays held now are read
    undecided = (
        select(GamePlay.id)
        .where(
            GamePlay.order_id == Order.id,
            GamePlay.held_at.is_not(None),
            GamePlay.deck_sold.is_(None),
        )
        .correlate(Order)
        .exists()
    )
    return (
        select(Order.id)
        .join(User, User.id == Order.user_id)
        .where(
            Order.id == VideoDelivery.order_id,
            or_(User.blocked.is_(True), and_(User.banned.is_(True), undecided)),
        )
        .correlate(VideoDelivery)
        .exists()
    )
