"""The secret room: its spin, and the withdrawal of the stars won in it."""

from typing import Literal, TypedDict

from pydantic import with_config

from shop_bot.services.games.shapes import STRICT

type WithdrawState = Literal["none", "run", "ready"]


@with_config(STRICT)
class ServerWithdraw(TypedDict):
    """The window of the withdrawal (services/games/withdraw.py)."""

    state: WithdrawState
    left: int
    """Seconds until it opens; 0 unless "run"."""
    days: int
    """The owner's setting."""
    min: int
    """The owner's setting: the fewest stars that are taken out."""
    available: int
    """The stars that can be taken out now: all the won and given ones (`ServerWallet.out`) when ready."""
    ask: bool
    """The last day's window is still to be shown."""
    need_deposit: bool
    """A top-up is asked of the player first; told from the window's first day (antifraud.py)."""
    wager_left: int
    """The stars still to be played before; told from the window's first day (antifraud.py)."""
    pending: int
    """The stars asked for and not sent yet."""


@with_config(STRICT)
class RoomEntered(TypedDict):
    """POST /api/room/enter."""

    withdraw: ServerWithdraw
    opened_now: bool
    """This very entry started the window."""


@with_config(STRICT)
class RoomSpin(TypedDict):
    """POST /api/room/spin (services/games/room.py). `withdraw` and `opened_now` are as
    /api/room/enter answers them: the spin starts the window when the entry's own request was lost."""

    spin_id: int
    prize_id: int
    index: int
    """The sector's place on the wheel."""
    stars: int
    """What the spin paid when it was made."""
    keys: int
    stars_balance: int
    withdraw: ServerWithdraw
    opened_now: bool


@with_config(STRICT)
class Withdrawn(TypedDict):
    """POST /api/withdraw: all the won and given stars are taken out, the ones to play with stay; a repeat answers the
    same."""

    amount: int
    stars_balance: int
    withdraw: ServerWithdraw
