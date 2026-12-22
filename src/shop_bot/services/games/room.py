"""The secret room's star wheel: one key (given for a sold video, deck.py) pays for one spin.

The wheel is the table `room_sectors`: 4 to 12 sectors in order (id 1..N is the place on the
wheel), each with its stars and weight, which the owner edits (room_editor.py). A spin is
idempotent by `request_id` (`room_spins`); the stars go to the player's wallet with a `win` row
of the ledger (`star_moves`), in the same transaction as the key taken.

The big sectors are for the players who pay: one who paid fewer than `room_top_deposit` Stars in
all (stars, tries or videos bought; won stars do not count) draws only from the sectors of
`room_free_cap` stars and less, the others' weight left out (`open_weights`). Both are
the owner's numbers; 0 in either means no such limit."""

import random
import secrets
from typing import Any

from shop_bot import analytics
from shop_bot.db.models.room import RoomSpin
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import journal
from shop_bot.services.i18n import mark, t

_RNG = secrets.SystemRandom()
Sector = tuple[int, int, int]  # (id, stars, weight)
NO_KEYS = mark("Нет ключей. Продай выигранное видео — каждое даёт ключ.")
SPIN_TAKEN = mark("Этот запрос уже использован.")


class NoKeys(Notice):
    """The player has no key: the page tells to sell a video (it gets error "no_keys")."""


async def wheel(uow: Uow) -> list[Sector]:
    """The sectors in their order on the wheel: (id, stars, weight)."""
    return [(s.id, s.stars, s.weight) for s in await uow.wallet.sectors()]


TOP_DEPOSIT, FREE_CAP = "room_top_deposit", "room_free_cap"


async def open_weights(uow: Uow, user_id: int, sectors: list[Sector]) -> list[int]:
    """The weight each sector is drawn with for this player. The list and its order never change,
    so a spin's index is the place the players' wheel shows."""
    usual = [weight for *_, weight in sectors]
    need, cap = await uow.settings.get_int(TOP_DEPOSIT), await uow.settings.get_int(FREE_CAP)
    if need <= 0 or cap <= 0 or await uow.wallet.paid_total(user_id) >= need:
        return usual
    small = [weight if stars <= cap else 0 for _, stars, weight in sectors]
    return small if any(small) else usual  # a wheel of big sectors alone stays as it is


async def room_json(uow: Uow) -> dict[str, Any]:
    return {
        "prizes": [{"id": sector_id, "stars": stars} for sector_id, stars, _ in await wheel(uow)]
    }


async def _body(uow: Uow, spin: RoomSpin) -> dict[str, int]:
    """`index` is the sector's place on the wheel; `stars` what the spin paid when it was made."""
    user = await uow.users.get(spin.user_id)
    ids = [sector_id for sector_id, _, _ in await wheel(uow)]
    return {
        "spin_id": spin.id,
        "prize_id": spin.prize_id,
        "index": ids.index(spin.prize_id)
        if spin.prize_id in ids
        else min(spin.prize_id, len(ids)) - 1,
        "stars": spin.stars,
        "keys": user.game_keys if user else 0,
        "stars_balance": user.game_stars if user else 0,
    }


async def spin(
    uow: Uow,
    user_id: int,
    request_id: str,
    rng: random.Random | None = None,
    *,
    admin: bool = False,
) -> dict[str, int]:
    """One spin for one key; a repeated `request_id` returns the spin it made and charges
    nothing. `admin`: the owner's own spin, left out of the statistics. Commits."""
    try:
        await uow.video_starter.lock(user_id)
        known = await uow.wallet.spin_by_request(request_id)
        if known is not None:
            if known.user_id != user_id:
                raise Notice(t(SPIN_TAKEN))
            return await _body(uow, known)
        if not await uow.wallet.take_key(user_id):
            raise NoKeys(t(NO_KEYS))
        sectors = await wheel(uow)
        weights = await open_weights(uow, user_id, sectors)
        prize_id, stars, _ = (rng or _RNG).choices(sectors, weights=weights)[0]
        made = await uow.wallet.add_spin(
            RoomSpin(user_id=user_id, request_id=request_id, prize_id=prize_id, stars=stars)
        )
        limited = weights != [weight for *_, weight in sectors]
        await journal.room_spun(uow, made, limited=limited, admin=admin)
        if stars > 0:
            await uow.wallet.change(user_id, stars, "win", made.id)
        analytics.on_commit(uow, user_id, "room_spin", {"stars": stars})  # one key spent
        await uow.commit()
        return await _body(uow, made)
    except BaseException:  # Includes validation and cancellation: never leave a writer lock open.
        await uow.rollback()
        raise
