"""Keep every starter buyer's video in order of reservation and position across workers."""

from datetime import datetime
from functools import cache

from sqlalchemy import case, or_, select
from sqlalchemy.orm import aliased

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import Order
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.video_starter import VideoStarterItem

NEVER = datetime(9999, 1, 1)  # the queue rows of a held offer wait for the answer, not a time


@cache  # the same condition for every claim: SQLAlchemy takes longer to build it than to run it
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
    # A won deck waiting for the player's choice (services/games/deck.py) is not his yet and may
    # wait up to its whole hold: his other orders must not wait behind it (its own rows keep
    # their order).
    held = (
        select(GamePlay.id)
        .where(
            earlier.order_id != VideoDelivery.order_id,
            GamePlay.order_id == earlier.order_id,
            GamePlay.held_at.is_not(None),
            GamePlay.deck_sold.is_(None),
        )
        .exists()
    )
    unfinished = (
        select(earlier.id)
        .join(purchase, purchase.id == earlier.order_id)
        .where(
            purchase.user_id == owner,
            purchase.status != "cancelled",
            or_(
                earlier.order_id < VideoDelivery.order_id,
                (earlier.order_id == VideoDelivery.order_id)
                & (earlier.position < VideoDelivery.position),
            ),
            # "uncertain" waits for a person: the rest of the order must not wait with it.
            earlier.status.not_in(("sent", "cancelled", "uncertain")),
            # Only offered yet (services/games/sale.py, chest_rest.py): not the player's either.
            earlier.next_attempt_at < NEVER,
            ~held,
        )
        .correlate(VideoDelivery)
        .exists()
    )
    # CASE keeps the predecessor scan out of the common path for ordinary buyers.
    return case((ordered, unfinished), else_=False)
