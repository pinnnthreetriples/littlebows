"""The player's own discount: `offer` of the state, of a play and of the chests' answer."""

from typing import NotRequired, TypedDict

from pydantic import with_config

from shop_bot.services.games.shapes import STRICT


@with_config(STRICT)
class ServerOfferOption(TypedDict):
    """A count of videos to buy with the won discount; the only place the server states a video's price
    in stars to the game."""

    count: int
    price: str
    """The price with the discount: "300⭐", or "$2.99" where Stars do not pay."""
    was: str
    """The price before the discount: "400⭐", or "$3.99" where Stars do not pay."""
    hot: bool
    """The count the offer pushes."""
    url: str
    """Opens the bot on the payment screen of this count."""


@with_config(STRICT)
class ServerOfferPack(TypedDict):
    """The newbie's pack of tries, at its usual price."""

    count: int
    stars: int
    """0: Stars do not pay."""
    cents: int


@with_config(STRICT)
class ServerOfferTip(TypedDict):
    """What the discount saves, as the bot's own screen says it: on one video, on the pushed count of
    them, and that count."""

    one: str
    many: str
    count: str


@with_config(STRICT)
class ServerOffer(TypedDict):
    """The player's own discount (services/game_discount_offer.py `offer_json`): the one the next
    purchase gets, the newbie's or one won in a game: the biggest, of equal ones the one that ends
    first."""

    percent: int
    left: int
    """Seconds from the answer."""
    scope: str
    """What it is for ("video": the regular videos)."""
    videos_url: str
    """Opens the bot on its videos ("": the bot's name was not known)."""
    won: NotRequired[bool]
    """Only a discount won in a game."""
    options: NotRequired[list[ServerOfferOption]]
    """Only a discount won in a game: its counts with their prices ([]: the bot's name was not known)."""
    tip: NotRequired[ServerOfferTip | None]
    """Only a discount won in a game; null: the pushed count cannot be bought."""
    pack: NotRequired[ServerOfferPack]
    """Only the newbie's discount (services/newbie_offer.py `offer_json`), which has no `options`."""
