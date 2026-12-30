"""POST /api/events: the game's analytics events, checked here and sent on to PostHog (shop_bot/analytics.py).

The page sends batches: {"events": [{"name": "scene_view", "props": {"scene": "home"}, "ago": 1200}, ...]}.
Only the events of SCHEMA pass, each with only its listed properties, each value checked (a word from a list,
a whole number in a range, a yes/no, Telegram's version number): no value can carry text a person typed;
anything else is dropped, never stored. `ago`
says how many ms before the batch the event happened (at most 10 min): the server's clock dates it, not the
phone's. The player is the one the request signs in (api_guard: Telegram's sign-in; a site's session may not
post, so the site's players send none), sent as his anonymous ID; the language is his.
At most 25 events a batch and 8 KiB, 120 events a minute per player, 6 000 a minute in all: the rest is dropped
(a batch with nothing left to take is answered 429).
Off (404) while analytics is off: the page then sends nothing (/api/state says `events`)."""

import json
import re
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

from aiohttp import web

from shop_bot import analytics
from shop_bot.services.i18n import current
from shop_bot.webapp.keys import USER_ID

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
    *(
        "boot",
        "home",
        "wheel",
        "profile",
        "staking",
        "room",
        "sapper",
        "reels",
    ),  # scenes
    *("win", "room_win", "deck", "sapper_coach", "intro", "sheet"),  # what opens over them
)
PRIZE = one_of("video", "ticket", "discount", "stars", "chest", "empty", "bomb")
TG_VERSION = re.compile(r"\d{1,2}\.\d{1,2}")


def tg_version(v: Any) -> str | None:
    return v if isinstance(v, str) and TG_VERSION.fullmatch(v) else None


QUALITY = one_of("ultra", "high", "low", "lite")
PLATFORM = one_of(
    "android", "ios", "tdesktop", "macos", "weba", "webk", "web", "unigram", "unknown"
)
GAME = one_of("wheel", "sapper", "room")  # a play of «Барабаны» is told by its visit only
MS = whole(0, 600_000)
PERCENT = whole(0, 100)
COUNT = whole(0, 100_000)
STARS = whole(0, 100_000_000)

# The game's events (prototypes/minigames-next/src/services/events.ts sends them).
SCHEMA: dict[str, dict[str, Check]] = {
    "page_open": {"platform": PLATFORM, "quality": QUALITY, "tg_version": tg_version},
    "assets_ready": {"ms": MS, "quality": QUALITY},
    "game_ready": {"load_ms": MS, "quality": QUALITY, "platform": PLATFORM},
    # the loading screen has left: the whole wait. `first`: the first opening on this phone
    "game_shown": {"ms": MS, "first": yes_no, "quality": QUALITY, "platform": PLATFORM},
    "scene_view": {"scene": SCENE, "from": SCENE},
    "game_start": {"game": GAME, "paid": yes_no},
    "game_finish": {"game": GAME, "ms": MS, "prize": PRIZE},
    "game_abort": {"game": GAME, "ms": MS},
    # «Барабаны»: one for a whole visit, sent as the player leaves the screen or hides the page, and
    # only if he spun (including the neutral demo). Only real spins are in the database.
    "reels_visit": {
        "ms": whole(0, 86_400_000),
        **dict.fromkeys(("spins", "demo_spins", "runs", "fast", "auto", "taps"), COUNT),
        **dict.fromkeys(("free", "bonus", "bought"), COUNT),  # the tickets by where they came from
        # the spins by what they gave
        **dict.fromkeys(("n_empty", "n_stars", "n_videos", "n_tries"), COUNT),
        **dict.fromkeys(("n_discount", "n_coupon"), COUNT),
        "cost": STARS,  # paid for the tickets
        **dict.fromkeys(("stars", "videos", "tries"), STARS),  # won in all
        **dict.fromkeys(("kept", "sold", "burned"), COUNT),  # what became of the videos
        **dict.fromkeys(("bonus_offered", "bonus_done", "caught"), COUNT),  # the mini-game
    },
    "reels_demo_buy": {"demo_spins": COUNT, "ms": MS},
    "short_open": {"what": one_of("stars", "tries", "keys"), "need": whole(0, 1_000_000)},
    "webgl_context_lost": {"scene": SCENE, "restored": yes_no},
    "perf_summary": {
        "scene": SCENE,
        "quality": QUALITY,
        "fps_p95": one_of("lt20", "20_30", "30_45", "45_55", "55_up"),
        "frames": whole(0, 1_000_000),
        # of those frames: later than 60 a second allow (18.5 ms), and seen as a stop (50 ms)
        **dict.fromkeys(("over_18", "over_50"), whole(0, 1_000_000)),
    },
    "dead_tap": {"scene": SCENE, "x": PERCENT, "y": PERCENT},
}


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


BUDGET = web.AppKey("events_budget", Budget)


async def post_events(request: web.Request) -> web.Response:
    if not analytics.on():
        raise web.HTTPNotFound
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
        analytics.capture(
            user_id,
            event,
            {**props, "source": "game", "lang": lang},
            at=now - timedelta(milliseconds=ago),
        )
    return web.Response(status=204)


def add_routes(app: web.Application) -> None:
    app[BUDGET] = Budget()
    app.router.add_post(PATH, post_events)
