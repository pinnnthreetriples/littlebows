"""A won deck of videos waits for the player's choice (deck.py): when it stops waiting."""

from datetime import datetime, timedelta

from shop_bot.db.models.games import GamePlay

# A deck nobody answered this long after the play is delivered in full, with no keys.
HOLD_TIMEOUT = timedelta(minutes=15)

# «Барабаны»: a won video burns when the player looks at it this long and does not choose. The page
# counts it and says so; the server only checks that it really has passed (deck.py).
BURN_AFTER = timedelta(seconds=6)


def waiting(play: GamePlay, now: datetime) -> bool:
    """The play's videos are held for the player's choice (`now` is UTC, like `held_at`)."""
    return play.held_at is not None and play.deck_sold is None and now < play.held_at + HOLD_TIMEOUT
