"""How each kind of prize of «Барабаны» reaches the player: one `Giver` per `ReelPrize.kind`.

A giver records what it gave on the spin's `game_plays` row, in the fields the other games use, so
the decks (deck.py), the chests (sale.py) and the history (history.py) work with a spin as with
any play. A new kind of prize is one more entry of GIVERS and nothing else. A giver runs inside
the spin's transaction: it never commits, and what it cannot give it raises, which undoes the
whole spin. «empty» (no win) has no giver."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.game_discount import grant
from shop_bot.services.games import chests, sale
from shop_bot.services.games.award import give_videos
from shop_bot.services.games.hold import HOLD_TIMEOUT
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.withdraw import begin


@dataclass(frozen=True)
class Win:
    """What a giver gets: the prize's `amount` for `user`, won by `play` (flushed: it has an id)
    `at` that moment (naive UTC)."""

    uow: Uow
    user: User
    play: GamePlay
    amount: int
    at: datetime
    chests: bool = False  # the page shows one video as three chests


@dataclass(frozen=True)
class Giver:
    give: Callable[[Win], Awaitable[None]]
    videos: bool = False  # it needs videos of the archive: not drawn when there are too few


async def _stars(win: Win) -> None:
    """Stars that can be taken out. No ledger row means no stars: never let that pass. They start
    the withdrawal's window: the player may never have a key to open it in the room."""
    if (
        await win.uow.wallet.change(win.user.id, win.amount, "reelwin", win.play.id, told=False)
        is None
    ):
        raise RuntimeError(f"Play {win.play.id}: {win.amount} stars were not credited")
    begin(win.user, win.at)  # after `change`, which reads the user again


async def _videos(win: Win) -> None:
    """Held for the player's choice to sell or keep them, exactly as a deck play (deck.py); one video
    comes as three chests (chests.py)."""
    hold_until = win.at + HOLD_TIMEOUT
    trio = await chests.three(win.uow, win.user.id) if win.chests and win.amount == 1 else None
    order, _ = await give_videos(win.uow, win.user, win.amount, hold_until=hold_until, chosen=trio)
    if order is not None:
        win.play.order_id, win.play.videos_count = order.id, win.amount
        win.play.held_at = win.at
    if trio:
        await chests.hold(win.uow, win.play)


async def _tries(win: Win) -> None:
    """A bought try wins bought tries; the free and the won ones win won tries."""
    win.play.tries_count = win.amount
    bonus = win.play.source != BOUGHT
    await win.uow.users.add_tries(
        win.user.id, win.amount, bonus=bonus, kind="prize", ref=win.play.id
    )


async def _discount(win: Win) -> None:
    """The three chests with the percent off, or the 24-hour coupon when they cannot be made."""
    win.play.discount_pct = win.amount
    if not await sale.start(win.uow, win.user, win.play, win.at):
        await _coupon(win)


async def _coupon(win: Win) -> None:
    """A percent off one purchase of regular videos, for 24 hours (game_discount.py)."""
    win.play.discount_pct, win.play.coupon = win.amount, True
    await grant(win.uow, win.play, win.amount, win.at)


GIVERS: dict[str, Giver] = {
    "stars": Giver(_stars),
    "videos": Giver(_videos, videos=True),
    "tries": Giver(_tries),
    "discount": Giver(_discount),
    "coupon": Giver(_coupon),
}
