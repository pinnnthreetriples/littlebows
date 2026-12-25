"""A newbie's three chests (services/games/chests.py) hold one order of three videos while the
player chooses; the deliveries of that order must not leave before the choice."""

from functools import cache

from sqlalchemy import select
from sqlalchemy.sql.selectable import Exists

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.scenarios import NewbieChest
from shop_bot.db.models.video_delivery import VideoDelivery


@cache  # the same condition for every claim: SQLAlchemy takes longer to build it than to run it
def undecided() -> Exists:
    """The delivery's order has chests nobody has settled yet. Its rows fall due at the very
    moment the hold ends, so the dispatcher could take all three before the background tick
    gives the one first video (`settle_late`) and returns the other two. Ordinary decks have no
    chests and go out in full after their hold. `deck_sold` and `held_at` are there for the
    partial index of the open holds (game_plays has none on order_id): only the few plays held
    now are looked at. Without `held_at` every play that never was a deck is read for each row."""
    return (
        select(NewbieChest.play_id)
        .join(GamePlay, GamePlay.id == NewbieChest.play_id)
        .where(
            GamePlay.order_id == VideoDelivery.order_id,
            GamePlay.held_at.is_not(None),
            GamePlay.deck_sold.is_(None),
            NewbieChest.outcome.is_(None),
        )
        .correlate(VideoDelivery)
        .exists()
    )
