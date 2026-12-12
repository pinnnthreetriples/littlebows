"""The secret room's star wheel: one key (given for a sold video, deck.py) pays for one spin.

The wheel is a fixed table in code, in the order of its sectors: (id, stars, weight). A spin is
idempotent by `request_id` (`room_spins`); the stars go to the player's wallet with a `win` row
of the ledger (`star_moves`), in the same transaction as the key taken."""

import random
import secrets
from typing import Any

from shop_bot.db.models.room import RoomSpin
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import mark, t

_RNG = secrets.SystemRandom()
PRIZES: tuple[tuple[int, int, int], ...] = (
    (1, 100, 1),
    (2, 0, 30),
    (3, 5, 25),
    (4, 20, 10),
    (5, 2, 30),
    (6, 30, 6),
    (7, 10, 15),
    (8, 50, 3),
)
NO_KEYS = mark("Нет ключей. Продайте выигранное видео — каждое даёт ключ.")
SPIN_TAKEN = mark("Этот запрос уже использован.")


class NoKeys(Notice):
    """The player has no key: the page tells to sell a video (it gets error "no_keys")."""


def room_json() -> dict[str, Any]:
    return {"prizes": [{"id": prize_id, "stars": stars} for prize_id, stars, _ in PRIZES]}


async def _body(uow: Uow, spin: RoomSpin) -> dict[str, int]:
    user = await uow.users.get(spin.user_id)
    return {
        "spin_id": spin.id,
        "prize_id": spin.prize_id,
        "index": [prize_id for prize_id, _, _ in PRIZES].index(spin.prize_id),
        "stars": spin.stars,
        "keys": user.game_keys if user else 0,
        "stars_balance": user.game_stars if user else 0,
    }


async def spin(
    uow: Uow, user_id: int, request_id: str, rng: random.Random | None = None
) -> dict[str, int]:
    """One spin for one key; a repeated `request_id` returns the spin it made and charges
    nothing. Commits."""
    try:
        await uow.video_starter.lock(user_id)
        known = await uow.wallet.spin_by_request(request_id)
        if known is not None:
            if known.user_id != user_id:
                raise Notice(t(SPIN_TAKEN))
            return await _body(uow, known)
        if not await uow.wallet.take_key(user_id):
            raise NoKeys(t(NO_KEYS))
        prize_id, stars, _ = (rng or _RNG).choices(PRIZES, weights=[w for *_, w in PRIZES])[0]
        made = await uow.wallet.add_spin(
            RoomSpin(user_id=user_id, request_id=request_id, prize_id=prize_id, stars=stars)
        )
        if stars > 0:
            await uow.wallet.change(user_id, stars, "win", made.id)
        await uow.commit()
        return await _body(uow, made)
    except BaseException:  # Includes validation and cancellation: never leave a writer lock open.
        await uow.rollback()
        raise
