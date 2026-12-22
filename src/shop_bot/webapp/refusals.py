"""The answers to a play the player cannot make now: the page acts on the word in `error`."""

from aiohttp import web

from shop_bot.services.games.spend import NoStars, NoTries, PriceChanged


def refusal(notice: PriceChanged | NoTries | NoStars) -> web.Response:
    """The page reads the price again, offers to buy tries or offers to top up the stars."""
    if isinstance(notice, PriceChanged):
        error, status = "price_changed", 409
    else:
        error, status = "no_tries" if isinstance(notice, NoTries) else "no_stars", 400
    return web.json_response({"error": error, "message": str(notice)}, status=status)
