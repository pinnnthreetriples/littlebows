"""What is paid, given and remembered: an invoice, a gift for the stars spent, the history."""

from typing import Literal, NotRequired, TypedDict

from pydantic import with_config

from shop_bot.services.games.shapes import STRICT

type GiftKind = Literal["super", "full"]
type GiftState = Literal["save", "ready", "taken"]


@with_config(STRICT)
class ServerGift(TypedDict):
    """A gift for the stars spent in the games (services/games/gifts.py)."""

    kind: GiftKind
    goal: int
    """In stars."""
    count: int
    """The videos of "super", else 0."""
    state: GiftState
    url: str | None
    """The archive's link once "full" is taken."""


@with_config(STRICT)
class ServerGifts(TypedDict):
    spent: int
    items: list[ServerGift]
    """A gift the owner has not set up is not here."""


@with_config(STRICT)
class GiftTaken(TypedDict):
    """POST /api/gift: the gift is given once, a repeat answers the same."""

    gifts: ServerGifts


@with_config(STRICT)
class Bill(TypedDict):
    """The invoice of POST /api/tries/buy and /api/wallet/topup (webapp/api_pay.py)."""

    url: str
    """The link to pay. "": what was bought is here (a promo code took the whole price off,
    or the game's own stars paid for it)."""
    id: NotRequired[int]
    """Its number, which the state's `settled` tells once it is paid and given; none when
    there is nothing to pay (`url` is "")."""
    method: NotRequired[str]
    """Only for tries: the way to pay asked for."""


@with_config(STRICT)
class HistoryItem(TypedDict):
    """A line of the player's history (services/games/history.py)."""

    id: str
    """Unique in the history."""
    kind: str
    amount: int
    """Stars, videos, keys, tries or percent; negative when spent."""
    at: str
    """ISO, UTC, with "Z"."""
    gift: NotRequired[bool]
    """Only a gift of the days in a row: not won."""


@with_config(STRICT)
class HistoryPage(TypedDict):
    """GET /api/wallet/history, newest first."""

    items: list[HistoryItem]
    next: str | None
    """The cursor of the page after it, sent back as it came; null: there is no more."""
