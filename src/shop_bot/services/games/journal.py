"""The owner's record of every play, written with it in the same transaction (db/models/play_stats.py):

- the numbers the game was set to (`GameConfig`: prizes and weights, prices, limits, the room's
  sectors), one row per different set, so the results before and after an edit can be told apart;
- the weights of this very draw, what the play cost in stars, whether an admin made it;
- how the choice about the won videos ended (`chosen`), and which play a room's key came from.

It decides nothing: a play goes the same way with it or without. The admins' own plays are
marked, and the reports leave them out (repos/play_stats.py)."""

import hashlib
import json
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from shop_bot.db.models.games import GamePlay, GamePrize
from shop_bot.db.models.play_stats import PlayStat, RoomStat
from shop_bot.db.models.room import RoomSpin
from shop_bot.repos.uow import Uow
from shop_bot.services.games.economics import economics, paid_rtp, room_average
from shop_bot.services.games.policy import BOUGHT, paid_weight

POOL, ROOM = "pool", "room"
# Every setting of the owner that changes what a play gives or costs. The weekly correction's own
# factor is not one: it is in the weights of each play.
POOL_SETTINGS = (
    "game_try_price_stars",
    "game_try_price_cents",
    "video_price_stars",
    "newbie_chests_price",
    "game_week_video_cap",
    "game_day_bonus_cap",
    "game_week_video_budget",
    "stoploss_enabled",
    "first_paid_plays",
    "first_paid_boost_pct",
)
ROOM_SETTINGS = ("room_top_deposit", "room_free_cap")


@dataclass(frozen=True)
class Drawn:
    """The draw of a play: the prizes that could come out and the weight each had."""

    prizes: Sequence[GamePrize]
    weights: Sequence[int]
    tier_id: int
    admin: bool = False


async def _config(uow: Uow, kind: str, data: dict[str, Any]) -> int:
    text = json.dumps([kind, data], sort_keys=True, ensure_ascii=False)
    digest = hashlib.sha256(text.encode()).hexdigest()
    return await uow.play_stats.config(kind, digest, data)


def _prize(prize: GamePrize) -> dict[str, Any]:
    return {
        "id": prize.id,
        "videos": prize.videos_count,
        "tries": prize.tries_count,
        "discount": prize.discount_pct,
        "coupon": bool(prize.coupon),
        "weight": prize.weight,
        "paid_weight": paid_weight(prize),
    }


async def _pool_config(uow: Uow, tier_id: int) -> int:
    prizes = await uow.games.prizes(tier_id)
    sectors = [(s.stars, s.weight) for s in await uow.wallet.sectors()]
    settings = await uow.settings.many(POOL_SETTINGS)
    price = int(settings["game_try_price_stars"] or 0)
    rtp = paid_rtp(prizes, sectors, price)
    plan = {
        "rtp": None if rtp is None else round(rtp, 4),  # the stars a bought play gives per star
        "key": round(room_average(sectors), 2),  # the stars a key gives on average
        "videos": round(economics(prizes, paid=True).videos_per_play, 4),
    }
    data = {"prizes": [_prize(p) for p in prizes], "settings": settings, "plan": plan}
    return await _config(uow, POOL, data)


async def played(uow: Uow, play: GamePlay, drawn: Drawn) -> None:
    """The record of the play just made (it has its id, and its stars are paid)."""
    cost = 0
    if play.source == BOUGHT:
        cost = await uow.play_stats.paid_from_wallet(play.id) or await uow.gifts.last_try(
            play.user_id
        )
    pairs = zip(drawn.prizes, drawn.weights, strict=True)
    uow.add(
        PlayStat(
            play_id=play.id,
            config_id=await _pool_config(uow, drawn.tier_id),
            weights={str(prize.id): weight for prize, weight in pairs},
            cost=cost,
            admin=drawn.admin,
        )
    )
    await uow.flush()


async def chosen(uow: Uow, play_id: int, now: datetime, *, late: bool) -> None:
    """The choice about the play's videos is made (`late`: nobody answered in time)."""
    await uow.play_stats.chosen(play_id, now, late)


async def room_spun(uow: Uow, spin: RoomSpin, *, limited: bool, admin: bool) -> None:
    """The record of a room's spin (its key is taken already): `limited` when the big sectors were
    closed to the player."""
    sectors = [[s.id, s.stars, s.weight] for s in await uow.wallet.sectors()]
    settings = await uow.settings.many(ROOM_SETTINGS)
    config_id = await _config(uow, ROOM, {"sectors": sectors, "settings": settings})
    uow.add(RoomStat(spin_id=spin.id, config_id=config_id, limited=limited, admin=admin))
    await uow.play_stats.spend_key(spin.user_id, spin.id)
    await uow.flush()
