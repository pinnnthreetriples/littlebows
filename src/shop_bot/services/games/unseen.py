"""A play whose outcome the page never showed (the app was closed in the middle of it): the page asks
for it by its id (GET /api/plays/last?play=<id>) and shows it on the way back in."""

from datetime import datetime
from typing import Any

from shop_bot.repos.uow import Uow
from shop_bot.services.games.play import result_of
from shop_bot.services.games.sale import SALE_TIMEOUT
from shop_bot.services.games.view import play_json

UNSEEN_WINDOW = SALE_TIMEOUT  # as long as a win is still offered


async def unseen_play_json(
    uow: Uow, user_id: int, play_id: int, now: datetime
) -> dict[str, Any] | None:
    """The player's own play `play_id` while it is within UNSEEN_WINDOW, else None: a foreign id
    answers as an unknown one. For the new game only."""
    play = await uow.games.play_by_id(play_id)
    if play is None or play.user_id != user_id or now - play.created_at > UNSEEN_WINDOW:
        return None
    return await play_json(uow, await result_of(uow, play), now, True)
