"""«Набор целиком» of the owner's editor: /api/admin/set. The rules: services/games/economy_set.py.

Only admins get here: api_guard answers 403 to anyone else before a handler runs (every
/api/admin/* path). There is no price in a set, so any admin may put one, as any weight.

    GET /api/admin/set -> {set: the numbers now, before: the ones the last set replaced or null}
    PUT /api/admin/set  a set, whole: sectors [{stars, weight}] in the wheel's order, top_deposit,
                        free_cap, prizes [{videos, tries, discount, weight, paid_weight}],
                        week_video_cap, first_plays, first_boost
                       -> the same as GET, as saved; a refusal is {"message"} with 400 and writes
                          nothing"""

from typing import Any

from aiohttp import web

from shop_bot.services.errors import Notice
from shop_bot.services.games import economy_set, first_paid, room_editor
from shop_bot.services.games.economy_set import EconomySet
from shop_bot.services.games.pool import Kind
from shop_bot.services.games.prize import videos_word
from shop_bot.webapp.admin_api import (
    CAP,
    DISCOUNT,
    LIMITS,
    PAID_WEIGHT,
    TRIES,
    VIDEOS,
    WEIGHT,
    _int,
)
from shop_bot.webapp.api import body_of
from shop_bot.webapp.keys import UOW

GATE = ("top_deposit", "free_cap")
WEEK = "week_video_cap"
KEYS = {"sectors", *GATE, "prizes", WEEK, "first_plays", "first_boost"}
PRIZE_KEYS = {"videos", "tries", "discount", "weight", "paid_weight"}
BROKEN = "Набор не подходит: в нём чего-то не хватает или есть лишнее."


def _weights(prizes: object) -> dict[Kind, tuple[int, int]]:
    """(weight, paid weight) by what a prize gives, or a Notice."""
    if not isinstance(prizes, list):
        raise Notice(BROKEN)
    found: dict[Kind, tuple[int, int]] = {}
    for prize in prizes:
        if not isinstance(prize, dict) or set(prize) != PRIZE_KEYS:
            raise Notice(BROKEN)
        kind = (
            _int(prize, "videos", VIDEOS, "Видео"),
            _int(prize, "tries", TRIES, "Попытка"),
            _int(prize, "discount", DISCOUNT, "Скидка"),
        )
        name = videos_word(*kind)
        if kind in found:
            raise Notice(economy_set.TWICE.format(name=name))
        found[kind] = (
            _int(prize, "weight", WEIGHT, f"«{name}», вес"),
            _int(prize, "paid_weight", PAID_WEIGHT, f"«{name}», вес за купленную"),
        )
    return found


def _checked(body: dict[str, Any]) -> EconomySet:
    if set(body) != KEYS:
        raise Notice(BROKEN)
    return EconomySet(
        sectors=room_editor.check_sectors(body["sectors"]),
        gate=room_editor.check_gate(*(body[key] for key in GATE)),
        weights=_weights(body["prizes"]),
        week_videos=_int(body, WEEK, CAP, LIMITS[WEEK][1]),
        first=(
            _int(body, "first_plays", (0, first_paid.PLAYS_MAX), "Первых купленных"),
            _int(body, "first_boost", first_paid.BOOST_RANGE, "Насколько чаще"),
        ),
    )


async def get_set(request: web.Request) -> web.Response:
    uow = request[UOW]
    return web.json_response(
        {"set": await economy_set.set_json(uow), "before": await economy_set.before_json(uow)}
    )


async def put_set(request: web.Request) -> web.Response:
    await economy_set.apply(request[UOW], _checked(await body_of(request)))
    return await get_set(request)


def add_routes(app: web.Application) -> None:
    app.router.add_get("/api/admin/set", get_set)
    app.router.add_put("/api/admin/set", put_set)
