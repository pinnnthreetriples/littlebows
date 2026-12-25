"""The owner's editor of the games, inside the Mini App: /api/admin/*.

Only admins get here: api_guard answers 403 to anyone else before a handler runs. Every
change (a price is only the main admin's: services/main_only.py) goes through
services/games/editor.py, the same functions the bot's «🎮 Игры» uses. A
change answers with what it changed as it is now (the game, or the prize pool every game shares),
so the page redraws from the answer."""

from typing import Any

from aiohttp import web

from shop_bot.db.models.games import Game
from shop_bot.repos.uow import Uow
from shop_bot.services import admins, main_only
from shop_bot.services.errors import Notice
from shop_bot.services.games import editor, first_paid, payout, prize_rules, stoploss
from shop_bot.services.games.admin_view import (
    editor_state,
    game_json,
    pool_json,
    settings_json,
)
from shop_bot.services.games.economics import check_live_rtp
from shop_bot.services.games.limits import set_cap
from shop_bot.webapp.api import body_of
from shop_bot.webapp.keys import CONFIG, MAKER, UOW, USER_ID

VIDEOS = (0, 100)
TRIES = (0, 100)  # tries a prize gives: 0 is none
DISCOUNT = (0, prize_rules.DISCOUNT_MAX)  # the percent off a prize gives: 0 is none
WEIGHT = (editor.WEIGHT_MIN, editor.WEIGHT_MAX)
PAID_WEIGHT = (editor.PAID_WEIGHT_MIN, editor.PAID_WEIGHT_MAX)  # 0: never with a bought try
CAP = (0, editor.CAP_MAX)  # a hidden limit; 0 is no limit
# The hidden limits as the API names them -> limits.KEYS.
LIMITS = {
    "week_video_cap": ("week_videos", "Видео в неделю на игрока"),
    "day_bonus_cap": ("day_tries", "Выигранных попыток в день"),
    "week_video_budget": ("week_budget", "Бюджет видео в неделю"),
}
TITLE_MAX = 40
STARS = (1, 100_000)
CENTS = (1, 10_000_000)
MOVES = {"up": -1, "down": 1}
HOUR = (0, 23)  # the reminder's hour, Moscow time
# The owner's switches as the API names them.
SWITCHES = {
    "reminder_enabled": editor.set_reminder,
    "streak_enabled": editor.set_streak,
    "sapper_enabled": editor.set_sapper,
}
BAD = "Некорректный запрос."
ID_DIGITS = 18  # a longer id does not fit SQLite's integer: it is no row of ours


def _int(body: dict[str, Any], key: str, low_high: tuple[int, int], label: str) -> int:
    value = body[key]
    low, high = low_high
    if isinstance(value, bool) or not isinstance(value, int) or not low <= value <= high:
        raise Notice(f"{label}: целое число от {low} до {high}.")
    return value


def _title(value: object) -> str | None:
    """The prize's own name; empty or null gives it back to «Пусто» / «N видео»."""
    if value is None:
        return None
    if not isinstance(value, str) or len(value.strip()) > TITLE_MAX:
        raise Notice(f"Название — не длиннее {TITLE_MAX} символов.")
    return value.strip() or None


PRIZE_KEYS = ("videos", "tries", "discount", "coupon", "weight", "paid_weight", "title")


def _paid_weight(body: dict[str, Any]) -> int | None:
    return (
        _int(body, "paid_weight", PAID_WEIGHT, "Вес для купленных попыток")
        if "paid_weight" in body
        else None
    )


def _coupon(body: dict[str, Any]) -> bool | None:
    """A discount as the 24-hour coupon (true) or as the chests at once (false); None: not asked."""
    value = body.get("coupon")
    if value is not None and not isinstance(value, bool):
        raise Notice(BAD)
    return value


def _known(body: dict[str, Any], *keys: str) -> None:
    if not body or not set(body) <= set(keys):
        raise Notice(BAD)


def _id(request: web.Request, name: str) -> int:
    raw = request.match_info[name]
    if not (raw.isascii() and raw.isdigit()) or len(raw) > ID_DIGITS:
        raise Notice(BAD)
    return int(raw)


async def _game(uow: Uow, request: web.Request) -> Game:
    return await editor.game_of(uow, _id(request, "game_id"))


async def _pool_answer(uow: Uow) -> web.Response:
    return web.json_response({"pool": await pool_json(uow)})


async def get_editor(request: web.Request) -> web.Response:
    """`editor_state` and `main_admin`: whether this admin may change the prices."""
    config = request.app[CONFIG]
    state = await editor_state(request[UOW], await admins.own(request[UOW], config))
    return web.json_response(state | {"main_admin": admins.is_main(config, request[USER_ID])})


async def add_prize(request: web.Request) -> web.Response:
    uow, body = request[UOW], await body_of(request)
    _known(body, *PRIZE_KEYS)
    if not {"videos", "weight"} <= set(body):
        raise Notice(BAD)
    title = _title(body.get("title"))
    discount = _int(body, "discount", DISCOUNT, "Скидка") if "discount" in body else 0
    main_only.require_discount(request.app[CONFIG], request[USER_ID], discount)
    prize = await editor.add_prize(
        uow,
        _int(body, "videos", VIDEOS, "Видео"),
        _int(body, "weight", WEIGHT, "Вес"),
        tries=_int(body, "tries", TRIES, "Попытка") if "tries" in body else 0,
        paid_weight=_paid_weight(body),
        discount=discount,
        coupon=bool(_coupon(body)),
    )
    if title:
        await editor.set_title(uow, request.app[MAKER], request.app[CONFIG], prize, title)
    return await _pool_answer(uow)


async def patch_game(request: web.Request) -> web.Response:
    uow, body = request[UOW], await body_of(request)
    game = await _game(uow, request)
    _known(body, "enabled")
    if not isinstance(body["enabled"], bool):
        raise Notice(BAD)
    await editor.set_enabled(uow, game, body["enabled"])
    own = await admins.own(uow, request.app[CONFIG])
    return web.json_response({"game": await game_json(uow, game, own)})


async def patch_prize(request: web.Request) -> web.Response:
    uow, body = request[UOW], await body_of(request)
    prize = await editor.prize_of(uow, _id(request, "prize_id"))
    _known(body, *PRIZE_KEYS)
    videos = _int(body, "videos", VIDEOS, "Видео") if "videos" in body else None
    weight = _int(body, "weight", WEIGHT, "Вес") if "weight" in body else None
    tries = _int(body, "tries", TRIES, "Попытка") if "tries" in body else None
    discount = _int(body, "discount", DISCOUNT, "Скидка") if "discount" in body else None
    if discount != prize.discount_pct:  # a big one from the main admin may stay
        main_only.require_discount(request.app[CONFIG], request[USER_ID], discount)
    title = _title(body["title"]) if "title" in body else prize.title
    paid = _paid_weight(body)
    await editor.edit_prize(uow, prize, videos, weight, tries, paid, discount, _coupon(body))
    if "title" in body:
        editor.note_title(uow, prize, title)
        await editor.set_title(uow, request.app[MAKER], request.app[CONFIG], prize, title)
    return await _pool_answer(uow)


async def put_payout(request: web.Request) -> web.Response:
    """The paid wheel by its return and hit rate, in percents (services/games/payout.py)."""
    uow, body = request[UOW], await body_of(request)
    _known(body, "rtp", "hit", "stoploss", "first_plays", "first_boost")
    if "first_plays" in body or "first_boost" in body:  # services/games/first_paid.py
        if set(body) != {"first_plays", "first_boost"}:
            raise Notice(BAD)
        plays = _int(body, "first_plays", (0, first_paid.PLAYS_MAX), "Первых купленных")
        boost = _int(body, "first_boost", first_paid.BOOST_RANGE, "Насколько чаще")
        await check_live_rtp(uow, first=(plays, boost), only_when_open=True)
        await uow.settings.set(first_paid.PLAYS, str(plays))
        await uow.settings.set(first_paid.BOOST, str(boost))
        return await _pool_answer(uow)
    if "stoploss" in body:  # the weekly correction's switch (services/games/stoploss.py)
        if not isinstance(body["stoploss"], bool) or len(body) > 1:
            raise Notice(BAD)
        await stoploss.set_enabled(uow, body["stoploss"])
        return await _pool_answer(uow)
    if not {"rtp", "hit"} <= set(body):
        raise Notice(BAD)
    rtp = _int(body, "rtp", payout.RTP_RANGE, "Отдача")
    hit = _int(body, "hit", payout.HIT_RANGE, "Выигрышных попыток")
    await payout.apply(uow, rtp, hit)
    return await _pool_answer(uow)


async def delete_prize(request: web.Request) -> web.Response:
    uow = request[UOW]
    prize = await editor.prize_of(uow, _id(request, "prize_id"))
    await editor.delete_prize(uow, prize)
    return await _pool_answer(uow)


async def move_prize(request: web.Request) -> web.Response:
    uow, body = request[UOW], await body_of(request)
    prize = await editor.prize_of(uow, _id(request, "prize_id"))
    _known(body, "direction")
    if body["direction"] not in MOVES:
        raise Notice(BAD)
    await editor.move_prize(uow, prize, MOVES[body["direction"]])
    return await _pool_answer(uow)


async def patch_settings(request: web.Request) -> web.Response:
    uow, body = request[UOW], await body_of(request)
    _known(body, "price_stars", "price_cents", *SWITCHES, "reminder_hour", *LIMITS)
    stars = _int(body, "price_stars", STARS, "Цена в Stars") if "price_stars" in body else None
    cents = _int(body, "price_cents", CENTS, "Цена в центах") if "price_cents" in body else None
    caps = {LIMITS[k][0]: _int(body, k, CAP, LIMITS[k][1]) for k in LIMITS if k in body}
    if stars is not None or cents is not None:
        main_only.require(request.app[CONFIG], request[USER_ID], main_only.PRICES)
    await editor.set_try_price(uow, stars, cents)
    for field, value in caps.items():
        await set_cap(uow, field, value)
    if "reminder_hour" in body:
        await editor.set_reminder_hour(uow, _int(body, "reminder_hour", HOUR, "Час напоминания"))
    for key, setter in SWITCHES.items():
        if key in body:
            if not isinstance(body[key], bool):
                raise Notice(BAD)
            await setter(uow, body[key])
    return web.json_response(await settings_json(uow))


def add_routes(app: web.Application) -> None:
    router = app.router
    router.add_get("/api/admin/editor", get_editor)
    router.add_post("/api/admin/prizes", add_prize)
    router.add_patch("/api/admin/games/{game_id}", patch_game)
    router.add_patch("/api/admin/prizes/{prize_id}", patch_prize)
    router.add_delete("/api/admin/prizes/{prize_id}", delete_prize)
    router.add_post("/api/admin/prizes/{prize_id}/move", move_prize)
    router.add_patch("/api/admin/settings", patch_settings)
    router.add_put("/api/admin/payout", put_payout)
