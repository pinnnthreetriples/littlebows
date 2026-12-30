"""The secret room: its spin, and the withdrawal of won game stars."""

from typing import Literal, TypedDict

from pydantic import with_config

from shop_bot.services.games.shapes import STRICT


@with_config(STRICT)
class ServerWithdraw(TypedDict):
    """The player's withdrawal eligibility (services/games/withdraw.py)."""

    min: int
    """The owner's setting: the fewest stars that can be withdrawn at once."""
    available: int
    """The stars that can be withdrawn right now (partial up to the wagering cap if >= min, else 0)."""
    need_deposit: bool
    """A top-up is asked of the player first (antifraud.py)."""
    wager_left: int
    """The stars still to be played before the minimum withdrawal is unlocked (antifraud.py)."""
    wager_tries: int
    """Exact bought tries still to play before the minimum withdrawal is unlocked (antifraud.py)."""
    pending: int
    """The stars asked for and not sent yet."""


@with_config(STRICT)
class RoomSpin(TypedDict):
    """POST /api/room/spin (services/games/room.py)."""

    spin_id: int
    prize_id: int
    index: int
    """The sector's place on the wheel."""
    stars: int
    """What the spin paid when it was made."""
    keys: int
    stars_balance: int
    withdraw: ServerWithdraw


@with_config(STRICT)
class Withdrawn(TypedDict):
    """POST /api/withdraw: the eligible won/given stars are taken out, the rest stay; a repeat
    answers the same."""

    amount: int
    stars_balance: int
    stars_out: int
    """Exact won-stars balance remaining after the withdrawal."""
    withdraw: ServerWithdraw


@with_config(STRICT)
class WithdrawStatus(TypedDict):
    """Status of one withdrawal request (`GET /api/withdraw?request_id=...`)."""

    status: Literal["none", "new", "sent", "rejected"]
    amount: int
    """Stars of that request (0 when status == "none")."""
    stars_balance: int
    stars_out: int
    withdraw: ServerWithdraw
