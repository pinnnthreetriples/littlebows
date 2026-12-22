"""POST /api/events: the game's analytics events, checked here, sent on to PostHog (shop_bot/analytics.py)
and, those of `STORED`, kept in our own database for the owner's report (services/games/report.py).

The page sends batches: {"events": [{"name": "scene_view", "props": {"scene": "home"}, "ago": 1200}, ...]}.
Only the events of SCHEMA pass, each with only its listed properties, each value checked (a word from a list,
a whole number in a range, a yes/no, Telegram's version number): no value can carry text a person typed;
anything else is dropped, never stored. `play` is the play's number: it is kept only here, PostHog
does not get it. `ago`
says how many ms before the batch the event happened (at most 10 min): the server's clock dates it, not the
phone's. The player is the one the request signs in (api_guard: Telegram's sign-in; a site's session may not
post, so the site's players send none), sent as his anonymous ID; the language is his.
At most 25 events a batch and 8 KiB, 120 events a minute per player, 6 000 a minute in all: the rest is dropped
(a batch with nothing left to take is answered 429).
Without a PostHog key the events are only kept here. An admin's own are not kept."""

import json
import re
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

from aiohttp import web

from shop_bot import analytics
from shop_bot.db.models.play_stats import GameEvent
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import current
from shop_bot.webapp.keys import IS_ADMIN, UOW, USER_ID

PATH = "/api/events"
MAX_BYTES = 8 * 1024
MAX_EVENTS = 25
PER_USER = 120
IN_ALL = 6000
WINDOW_S = 60
USERS_KEPT = 20_000
MAX_AGO_MS = 10 * 60 * 1000

Check = Callable[[Any], analytics.Value | None]


def one_of(*words: str) -> Check:
    allowed = frozenset(words)
    return lambda v: v if isinstance(v, str) and v in allowed else None


def whole(low: int, high: int) -> Check:
    return lambda v: (
        v if isinstance(v, int) and not isinstance(v, bool) and low <= v <= high else None
    )


def yes_no(v: Any) -> bool | None:
    return v if isinstance(v, bool) else None


# The game's screens (its scenes and their windows) and what a game can give: words from these lists only, so no
# value can carry anything a person typed. The page sends nothing else (src/services/events.ts).
SCENE = one_of(
    *("boot", "home", "wheel", "profile", "staking", "room", "sapper", "samples"),  # scenes
    *("win", "room_win", "deck", "sapper_coach", "intro", "sheet"),  # what opens over them
)
PRIZE = one_of("video", "ticket", "discount", "stars", "chest", "empty", "bomb")
TG_VERSION = re.compile(r"\d{1,2}\.\d{1,2}")


BUILD = re.compile(r"[\w-]{8}")  # the hash in the name of the page's main file


def build(v: Any) -> str | None:
    return v if isinstance(v, str) and BUILD.fullmatch(v) else None


def tg_version(v: Any) -> str | None:
    return v if isinstance(v, str) and TG_VERSION.fullmatch(v) else None


HATS = re.compile(r"(?!.*(.).*\1)[0-8]{1,9}")  # the hats opened, in order: each once


def hats(v: Any) -> str | None:
    return v if isinstance(v, str) and HATS.fullmatch(v) else None


QUALITY = one_of("ultra", "high", "low", "lite")
PLATFORM = one_of(
    "android", "ios", "tdesktop", "macos", "weba", "webk", "web", "unigram", "unknown"
)
GAME = one_of("wheel", "sapper", "room")
MS = whole(0, 600_000)
PLAY = whole(1, 2**31)  # the play's own number: kept here, never sent on
PERCENT = whole(0, 100)

# The game's events (prototypes/minigames-next/src/services/events.ts sends them).
SCHEMA: dict[str, dict[str, Check]] = {
    "page_open": {
        "platform": PLATFORM,
        "quality": QUALITY,
        "tg_version": tg_version,
        "build": build,
    },
    "assets_ready": {"ms": MS, "quality": QUALITY},
    "game_ready": {"load_ms": MS, "quality": QUALITY, "platform": PLATFORM, "build": build},
    "scene_view": {"scene": SCENE, "from": SCENE},
    "game_start": {"game": GAME, "paid": yes_no, "play": PLAY},
    "game_finish": {"game": GAME, "ms": MS, "prize": PRIZE, "play": PLAY},
    "game_abort": {"game": GAME, "ms": MS, "play": PLAY},
    "shop_open": {"what": one_of("stars", "tries"), "scene": SCENE},
    "sapper_round": {"hats": hats, "play": PLAY, "done": yes_no},
    "short_open": {
        "what": one_of("stars", "tries", "keys"),
        "need": whole(0, 1_000_000),
        "scene": SCENE,
    },
    "webgl_context_lost": {"scene": SCENE, "restored": yes_no},
    "perf_summary": {
        "scene": SCENE,
        "quality": QUALITY,
        "fps_p95": one_of("lt20", "20_30", "30_45", "45_55", "55_up"),
        "frames": whole(0, 1_000_000),
    },
    "dead_tap": {"scene": SCENE, "x": PERCENT, "y": PERCENT},
}

# What the owner's report counts: visits, the screens, the games finished and left, what was missing.
STORED = frozenset(
    {
        *("game_ready", "scene_view", "game_start", "game_finish", "game_abort"),
        *("short_open", "shop_open"),
    }
)


def screen(body: dict[str, Any]) -> str | None:
    """The screen a purchase was asked for on, as the page says it (older pages do not)."""
    where = SCENE(body.get("from"))
    return where if isinstance(where, str) else None


def clean(raw: Any) -> tuple[str, dict[str, analytics.Value], int] | None:
    """One event as the page sent it → (name, its checked properties, ms ago); None for anything not listed."""
    if (
        not isinstance(raw, dict)
        or not isinstance(raw.get("name"), str)
        or raw["name"] not in SCHEMA
    ):
        return None
    event = str(raw["name"])
    props = raw.get("props")
    checks = SCHEMA[event]
    kept: dict[str, analytics.Value] = {}
    for key, value in props.items() if isinstance(props, dict) else ():
        check = checks.get(key)
        good = check(value) if check else None
        if good is not None:
            kept[key] = good
    ago = raw.get("ago")
    ms = ago if isinstance(ago, int) and not isinstance(ago, bool) and 0 <= ago <= MAX_AGO_MS else 0
    return event, kept, ms


@dataclass
class Budget:
    """Events per player and in all, counted per minute (each minute's counts start from zero)."""

    window: int = 0
    total: int = 0
    by_user: dict[int, int] = field(default_factory=dict)

    def take(self, user_id: int, wanted: int, now: float) -> int:
        """How many of `wanted` events this player may send now."""
        window = int(now // WINDOW_S)
        if window != self.window:
            self.window, self.total, self.by_user = window, 0, {}
        used = self.by_user.get(user_id, 0)
        if used == 0 and len(self.by_user) >= USERS_KEPT:
            return 0
        granted = max(0, min(wanted, PER_USER - used, IN_ALL - self.total))
        self.by_user[user_id] = used + granted
        self.total += granted
        return granted


async def _keep(
    uow: Uow, user_id: int, events: list[tuple[str, dict[str, analytics.Value], int]], now: datetime
) -> None:
    at = now.replace(tzinfo=None)  # as the database keeps it
    for event, props, ago in events:
        if event in STORED:
            made = at - timedelta(milliseconds=ago)
            uow.add(GameEvent(user_id=user_id, name=event, props=dict(props), created_at=made))
        play, opened = props.get("play"), props.get("hats")
        if isinstance(play, int) and isinstance(opened, str):
            await uow.play_stats.hats(user_id, play, opened)


BUDGET = web.AppKey("events_budget", Budget)


async def post_events(request: web.Request) -> web.Response:
    if request.content_length is not None and request.content_length > MAX_BYTES:
        raise web.HTTPRequestEntityTooLarge(max_size=MAX_BYTES, actual_size=request.content_length)
    # the whole body (a chunked one too: aiohttp caps it at the app's client_max_size, 1 MiB)
    body = await request.read()
    if len(body) > MAX_BYTES:
        raise web.HTTPRequestEntityTooLarge(max_size=MAX_BYTES, actual_size=len(body))
    try:
        data = json.loads(body)
    except (ValueError, UnicodeDecodeError, RecursionError):
        raise web.HTTPBadRequest from None
    raw = data.get("events") if isinstance(data, dict) else None
    if not isinstance(raw, list) or len(raw) > MAX_EVENTS:
        raise web.HTTPBadRequest
    events = [e for e in map(clean, raw) if e is not None]
    user_id = request[USER_ID]
    granted = request.app[BUDGET].take(user_id, len(events), time.monotonic())
    if events and not granted:
        raise web.HTTPTooManyRequests  # the page waits for its next batch
    now, lang = datetime.now(UTC), current()
    for event, props, ago in events[:granted]:
        sent = {key: value for key, value in props.items() if key != "play"}
        analytics.capture(
            user_id,
            event,
            {**sent, "source": "game", "lang": lang},
            at=now - timedelta(milliseconds=ago),
        )
    if not request[IS_ADMIN]:
        await _keep(request[UOW], user_id, events[:granted], now)
    return web.Response(status=204)


def add_routes(app: web.Application) -> None:
    app[BUDGET] = Budget()
    app.router.add_post(PATH, post_events)
