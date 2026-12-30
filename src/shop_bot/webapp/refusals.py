"""The answers to a play or a spin the player cannot make now: the page acts on the word in
`error`, the player reads `message`. And their count for the owner's statistics: how many a day
and why, never whose."""

import logging
from collections.abc import Awaitable, Callable

from aiohttp import web
from sqlalchemy.exc import SQLAlchemyError

from shop_bot.repos.games import POOL_KINDS
from shop_bot.services.errors import Notice
from shop_bot.services.games.antifraud import DepositRequired, WagerRequired
from shop_bot.services.games.daily import day_of, local_now
from shop_bot.services.games.reels.gears import GearsGone, GearsPaused
from shop_bot.services.games.reels.spin import NothingToWin, ReelsOff
from shop_bot.services.games.room import NoKeys
from shop_bot.services.games.spend import NoStars, NoTries, PriceChanged
from shop_bot.services.games.tries_for_stars import AccountOff
from shop_bot.services.games.withdraw import BelowMin, Rejected
from shop_bot.services.throttle import TooOften
from shop_bot.webapp.keys import CONFIG, IS_ADMIN, UOW

logger = logging.getLogger(__name__)
Known = dict[type[Notice], tuple[str, int]]
PLAY: Known = {
    PriceChanged: ("price_changed", 409),  # the page reads the price again
    NoTries: ("no_tries", 400),  # it offers to buy tries
    NoStars: ("no_stars", 400),
}
# A pack of tries bought from the player's account: nothing is taken, and the page reads its numbers again.
ACCOUNT: Known = {
    PriceChanged: ("price_changed", 409),
    NoStars: ("no_stars", 400),
    AccountOff: ("account_off", 409),
}
# «Барабаны» tell the page more. 409: it reads GET /api/reels again.
SPIN: Known = PLAY | {
    ReelsOff: ("reels_off", 409),
    NothingToWin: ("nothing_to_win", 409),
    GearsGone: ("gears_gone", 409),
    GearsPaused: ("gears_paused", 409),
    TooOften: ("too_often", 429),
}
ROOM: Known = {NoKeys: ("no_keys", 400)}  # the page tells to sell a video for a key
WITHDRAW: Known = {
    BelowMin: ("below_min", 400),
    DepositRequired: ("deposit_required", 400),
    WagerRequired: ("wager_required", 400),
    Rejected: ("rejected", 400),
}


def refusal(notice: Notice, known: Known = PLAY) -> web.Response:
    """The answer to one of the `known` refusals."""
    error, status = known[type(notice)]
    return web.json_response({"error": error, "message": str(notice)}, status=status)


def reason_of(error: Exception, known: Known) -> str:
    """The word the statistics count it by: «refused» for any other notice, «failed» for a failure."""
    word = known.get(type(error)) if isinstance(error, Notice) else None
    return word[0] if word else "refused" if isinstance(error, Notice) else "failed"


async def tally(request: web.Request, write: Callable[[], Awaitable[None]]) -> None:
    """Counts a refused play by `write`; an admin's is a check and does not count. The play has
    rolled everything back, so only the counter is written here."""
    if request[IS_ADMIN]:
        return
    try:
        await write()
        await request[UOW].commit()
    except SQLAlchemyError as error:  # never instead of the answer itself
        await request[UOW].rollback()
        logger.warning("A refused play was not counted: %s", error)


async def answer_refused(
    request: web.Request, error: Exception, known: Known, game: int | str
) -> web.Response:
    """Counts a play of the wheel, «Сапёр» (`game`: its id) or the secret room («room»), or a
    withdrawal («withdraw»), that was not made, and answers it when it is one of the `known`; what is
    not is raised again, for middleware.py."""

    async def write() -> None:
        uow, name = request[UOW], game
        if isinstance(name, int):
            asked = await uow.games.game(name)
            name = asked.kind if asked is not None and asked.kind in POOL_KINDS else ""
        if name:
            day = day_of(local_now(request.app[CONFIG]))
            await uow.play_draws.refused(day, name, reason_of(error, known))

    await tally(request, write)
    if isinstance(error, Notice) and type(error) in known:
        return refusal(error, known)
    raise error
