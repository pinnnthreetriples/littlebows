"""The answers to a play or a spin the player cannot make now: the page acts on the word in
`error`, the player reads `message`."""

from aiohttp import web

from shop_bot.services.errors import Notice
from shop_bot.services.games.reels.gears import GearsGone
from shop_bot.services.games.reels.spin import NothingToWin, ReelsOff
from shop_bot.services.games.spend import NoStars, NoTries, PriceChanged
from shop_bot.services.throttle import TooOften

PLAY: dict[type[Notice], tuple[str, int]] = {
    PriceChanged: ("price_changed", 409),  # the page reads the price again
    NoTries: ("no_tries", 400),  # it offers to buy tries
    NoStars: ("no_stars", 400),  # it offers to top up the stars
}
# «Барабаны» tell the page more. 409: it reads GET /api/reels again.
SPIN: dict[type[Notice], tuple[str, int]] = PLAY | {
    ReelsOff: ("reels_off", 409),
    NothingToWin: ("nothing_to_win", 409),
    GearsGone: ("gears_gone", 409),
    TooOften: ("too_often", 429),
}


def refusal(notice: Notice, known: dict[type[Notice], tuple[str, int]] = PLAY) -> web.Response:
    """The answer to one of the `known` refusals."""
    error, status = known[type(notice)]
    return web.json_response({"error": error, "message": str(notice)}, status=status)
