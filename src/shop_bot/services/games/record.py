"""Writes down how the wheel, «Сапёр» and the secret room drew, in the transaction of the play itself,
for the owner's statistics (db/models/play_draws.py). It decides nothing: it draws no random number
and changes no weight, and a play that is not made leaves no record.

The settings are found by a digest of what they are, so whatever editor changed any of them, the
first play after the change adds a row and no editor has to remember to; the same settings put back
are the same row. «pool» holds

    prizes:    every prize of the pool, also one the archive cannot pay out: id, videos, tries,
               discount, coupon, weight, paid_weight (as a bought try draws it). Its name is on the play
    settings:  POOL_SETTINGS. The week's correction moves its factor by itself: it is in the weights
               of each play, not here
    key_stars: what a key of the secret room wins on average

and «room» the `sectors` ([id, stars, weight]) and ROOM_SETTINGS."""

import hashlib
import json
import re
from collections.abc import Sequence
from datetime import datetime
from typing import Any

from shop_bot.db.models.games import GamePrize
from shop_bot.db.models.play_draws import PlayDraw
from shop_bot.repos.uow import Uow
from shop_bot.services.games import first_paid, limits, stoploss, video_price
from shop_bot.services.games.economics import room_average
from shop_bot.services.games.policy import Odds, paid_weight
from shop_bot.services.games.pool import Pool
from shop_bot.services.games.sapper import MOST

POOL, ROOM = "pool", "room"
POOL_SETTINGS = (
    *("game_try_price_stars", "game_try_price_cents", video_price.KEY),
    *limits.KEYS.values(),
    *(stoploss.ENABLED, first_paid.PLAYS, first_paid.BOOST),
)
ROOM_SETTINGS = ("room_top_deposit", "room_free_cap")
HATS = re.compile(rf"(?:([0-8])(?!.*\1)){{1,{MOST}}}")  # places of the field, none twice


async def _config(uow: Uow, kind: str, data: dict[str, Any]) -> int:
    digest = hashlib.sha256(json.dumps([kind, data], sort_keys=True).encode()).hexdigest()
    return await uow.play_draws.config(kind, digest, data)


def _prize(prize: GamePrize) -> dict[str, int | bool]:
    return {
        "id": prize.id,
        "videos": prize.videos_count,
        "tries": prize.tries_count,
        "discount": prize.discount_pct,
        "coupon": prize.coupon,
        "weight": prize.weight,
        "paid_weight": paid_weight(prize),
    }


async def drawn(uow: Uow, pool: Pool, odds: Odds, admin: bool) -> PlayDraw:
    """The record of a draw from `pool` by `odds`; the play that comes of it is still to be named."""
    data = {
        "prizes": [_prize(prize) for prize in pool.prizes],
        "settings": await uow.settings.many(POOL_SETTINGS),
        "key_stars": room_average([(s.stars, s.weight) for s in await uow.wallet.sectors()]),
    }
    weights = {str(p.id): w for p, w in zip(pool.drawable, odds.weights, strict=True)}
    return PlayDraw(config_id=await _config(uow, POOL, data), weights=weights, admin=admin)


def keep(uow: Uow, play_id: int, how: PlayDraw | None) -> None:
    """The draw made the play `play_id`: its record goes with it."""
    if how is not None:
        how.play_id = play_id
        uow.add(how)


async def room_config(uow: Uow, sectors: Sequence[tuple[int, int, int]]) -> int:
    """The id of what the secret room is set to now."""
    settings = await uow.settings.many(ROOM_SETTINGS)
    return await _config(uow, ROOM, {"sectors": [list(s) for s in sectors], "settings": settings})


async def chosen(uow: Uow, play_id: int, at: datetime, *, late: bool) -> bool:
    """The player chose what becomes of the won videos; `late`: the time ran out instead. False: a
    spin of «Барабаны», of which nothing is sent: the page tells of the whole visit."""
    spun = await uow.reels.spins.of_play(play_id)
    if spun is not None:
        spun.late = late
        return False
    await uow.play_draws.chosen(play_id, at, late)
    return True


async def hats_opened(uow: Uow, user_id: int, play_id: int, hats: object) -> None:
    """The hats of «Сапёр» as the page tells them; anything else it may say is left out."""
    if isinstance(hats, str) and HATS.fullmatch(hats):
        await uow.play_draws.hats(user_id, play_id, hats)
