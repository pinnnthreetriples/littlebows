"""The secret room's star wheel: one key (given for a sold video, deck.py) pays for one spin.

The wheel is the table `room_sectors`: 4 to 12 sectors in order (id 1..N is the place on the
wheel), each with its stars and weight, which the owner edits (room_editor.py). A spin is
idempotent by `request_id` (`room_spins`); the stars go to the player's wallet with a `win` row
of the ledger (`star_moves`), in the same transaction as the key taken. A spin starts the window
of the withdrawal too when the entry's own request was lost (withdraw.py): the answer tells it.

The big sectors are for the players who pay: one who paid fewer than `room_top_deposit` Stars in
all (stars, tries or videos bought; won stars do not count) draws only from the sectors of
`room_free_cap` stars and less, the others' weight left out (`open_weights`). Both are
the owner's numbers; 0 in either means no such limit."""

import random
import secrets
from collections.abc import Sequence

from shop_bot import analytics
from shop_bot.db.models.room import RoomSpin
from shop_bot.repos.uow import Uow
from shop_bot.services import suspicion
from shop_bot.services.errors import Notice
from shop_bot.services.games import record
from shop_bot.services.games.shapes.room import RoomSpin as SpinShape
from shop_bot.services.games.shapes.state import ServerRoom
from shop_bot.services.games.withdraw import begin, withdraw_json
from shop_bot.services.i18n import mark, t
from shop_bot.services.lifetime import utc_now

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


def small_only(sectors: Sequence[tuple[int, int]], cap: int) -> list[int]:
    """The weights of the (stars, weight) `sectors` with those of over `cap` stars left out."""
    small = [weight if stars <= cap else 0 for stars, weight in sectors]
    # a wheel of big sectors alone stays as it is
    return small if any(small) else [weight for _, weight in sectors]


async def open_weights(uow: Uow, user_id: int, sectors: list[Sector]) -> list[int]:
    """The weight each sector is drawn with for this player. The list and its order never change,
    so a spin's index is the place the players' wheel shows."""
    usual = [weight for *_, weight in sectors]
    need, cap = await uow.settings.get_int(TOP_DEPOSIT), await uow.settings.get_int(FREE_CAP)
    if need <= 0 or cap <= 0 or await uow.wallet.paid_total(user_id) >= need:
        return usual
    return small_only([(stars, weight) for _, stars, weight in sectors], cap)


async def room_json(uow: Uow) -> ServerRoom:
    return {
        "prizes": [{"id": sector_id, "stars": stars} for sector_id, stars, _ in await wheel(uow)]
    }


async def _body(uow: Uow, spin: RoomSpin, opened_now: bool = False) -> SpinShape:
    """`index` is the sector's place on the wheel; `stars` what the spin paid when it was made;
    `withdraw` and `opened_now` as an entry's answer has them (withdraw.py `enter`)."""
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
        "withdraw": await withdraw_json(uow, user, utc_now()),
        "opened_now": opened_now,
    }


async def spin(
    uow: Uow,
    user_id: int,
    request_id: str,
    rng: random.Random | None = None,
    *,
    admin: bool = False,
) -> SpinShape:
    """One spin for one key; a repeated `request_id` returns the spin it made and charges
    nothing. Commits."""
    try:
        await uow.video_starter.lock(user_id)
        known = await uow.wallet.spin_by_request(request_id)
        if known is not None:
            if known.user_id != user_id:
                suspicion.record(suspicion.FOREIGN, user_id)
                raise Notice(t(SPIN_TAKEN))
            return await _body(uow, known)
        key = await uow.wallet.take_key(user_id, kind="room")
        if key is None:
            raise NoKeys(t(NO_KEYS))
        sectors = await wheel(uow)
        weights = await open_weights(uow, user_id, sectors)
        prize_id, stars, _ = (rng or _RNG).choices(sectors, weights=weights)[0]
        made = await uow.wallet.add_spin(
            RoomSpin(
                user_id=user_id,
                request_id=request_id,
                prize_id=prize_id,
                stars=stars,
                config_id=await record.room_config(uow, sectors),
                limited=weights != [weight for *_, weight in sectors],
                admin=admin,
            )
        )
        key.ref = made.id
        if stars > 0:
            await uow.wallet.change(user_id, stars, "win", made.id)
        user = await uow.users.get(user_id)
        opened = user is not None and begin(user, utc_now())
        analytics.on_commit(uow, user_id, "room_spin", {"stars": stars})  # one key spent
        await uow.commit()
        return await _body(uow, made, opened)
    except BaseException:  # Includes validation and cancellation: never leave a writer lock open.
        await uow.rollback()
        raise
