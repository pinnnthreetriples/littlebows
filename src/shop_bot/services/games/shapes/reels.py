"""The screen of «Барабаны»; a spin's own answer is a Play (play.py)."""

from typing import NotRequired, TypedDict

from pydantic import with_config

from shop_bot.services.games.shapes import STRICT
from shop_bot.services.games.shapes.play import Play, ReelsKind


@with_config(STRICT)
class ServerReelsPrize(TypedDict):
    """What can be won, by which line, and how often (services/games/reels/view.py)."""

    kind: ReelsKind
    """Never "empty": it is left out of the list."""
    amount: int
    symbol: str
    """By the server's own name (services/reels/map.ts draws it)."""
    length: int
    """3 or 4 alike from the first reel."""
    rows: int
    """On how many lines."""
    free: float
    """The chance with a free or won ticket, 0 to 1."""
    bought: float
    """The chance with a bought one, 0 to 1."""


@with_config(STRICT)
class ServerReelsRound(TypedDict):
    """A round of «Лови шестерёнки» offered and not used yet (services/games/reels/gears.py)."""

    round: int
    """The play it came after."""
    all: int
    """The gears in it."""
    step: int
    """The percent points each caught one adds."""
    paused: NotRequired[bool]
    """True while the round still belongs to the player and is unused, but temporary closures
    suspended gears; omitted when active."""


@with_config(STRICT)
class ServerReels(TypedDict):
    """GET /api/reels (webapp/api_reels.py). Closed to the player, it tells only `waits`, `choice_seconds`
    and `last`."""

    open: bool
    prizes: list[ServerReelsPrize]
    choice_seconds: int
    """How long a won video waits for the choice on the screen."""
    waits: list[Play]
    """The spins whose videos or chests wait for the player's answer, oldest first."""
    gears: ServerReelsRound | None
    gears_next: int | None
    """How many spins at least until a round may be offered (1: the next one may bring it); null: the
    gears are switched off, or the reels closed."""
    last: str | None
    """The request_id of the player's newest spin; null: none yet."""
    tease_peeks: NotRequired[list[str]]
    """Up to three ready preview addresses for the first three reels. Omitted when none are available or previews are off."""
