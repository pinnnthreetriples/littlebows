"""POST /report: the game's error reports go to Sentry through this server (Sentry's `tunnel`).

Sentry does not take reports from Russian addresses, and the players are there; the server is not. The page's
Sentry SDK sends its envelopes (https://develop.sentry.dev/sdk/foundations/transport/envelopes/) here, and they
are sent on to the game's project, SENTRY_GAME_DSN, and nowhere else:
- the page carries no Sentry key: its DSN is the placeholder below. The envelope's header is rewritten to the real
  DSN, and an envelope naming any other DSN is refused;
- only error events and the SDK's client reports pass (no sessions, replays, attachments, spans);
- every event is cleaned like the bot's own (shop_bot/sentry.py): no page address with Telegram's data in its
  #fragment, no headers but the browser's name, no breadcrumbs, numbers and @usernames masked; the user only as
  the anonymous ID, when the page sends its Telegram sign-in (`Authorization: tma …`); the release is always the
  server's (the page's own is never trusted);
- at most 64 KiB an envelope, 20 a minute from one address, 300 a minute in all, 8 on their way at once; of the
  events, the same error 10 times an hour and 200 an hour in all (the rest is dropped here: the page is public and
  Sentry's free plan has 5 000 a month); a page of another site (its Origin) is refused;
- the request waits for Sentry asynchronously (10 s at most): the event loop never blocks on it.
Off (404) while SENTRY_GAME_DSN is empty."""

import json
import time
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urlsplit

import aiohttp
from aiohttp import web

from shop_bot import sentry
from shop_bot.anon import anon_id
from shop_bot.webapp.auth import InitDataError, validate_init_data
from shop_bot.webapp.envelope import BadEnvelope, Dsn, Item, json_object, parse, serialize
from shop_bot.webapp.keys import CONFIG

PATH = "/report"
# what the page's SDK is given instead of a real DSN (the game's src/services/errors.ts)
PLACEHOLDER = "https://game@report.invalid/1"
MAX_BYTES = 64 * 1024
PER_ADDRESS = 20
IN_ALL = 300
WINDOW_S = 60
AT_ONCE = 8
ADDRESSES_KEPT = 10_000
GAME_EVENTS_PER_HOUR = 200
LOOPBACK = frozenset({"127.0.0.1", "::1"})
ITEM_TYPES = frozenset({"event", "client_report"})
PASSED_HEADERS = ("Retry-After", "X-Sentry-Rate-Limits")
TIMEOUT = aiohttp.ClientTimeout(total=10)


PLACEHOLDER_DSN = Dsn.parse(PLACEHOLDER)


class ForeignDsn(Exception):
    pass


def clean_event(event: dict[str, Any], user: str | None, release: str | None) -> dict[str, Any]:
    """What the page's event may say: the error, the browser, the page's path; nothing about the player."""
    request = event.pop("request", None)
    for key in ("breadcrumbs", "user", "extra", "release"):
        event.pop(key, None)
    if isinstance(request, dict):
        url = urlsplit(str(request.get("url", "")))
        headers = request.get("headers")
        agent = headers.get("User-Agent") if isinstance(headers, dict) else None
        cleaned: dict[str, Any] = {"url": f"{url.scheme}://{url.netloc}{url.path}"}
        if isinstance(agent, str):
            cleaned["headers"] = {"User-Agent": agent}
        event["request"] = cleaned
    event = sentry.scrub(event)
    if user:
        event["user"] = {"id": user}
    if release:
        event["release"] = release
    return event


@dataclass
class Limits:
    """Envelopes per address and in all, counted per minute (each minute's counts start from zero)."""

    window: int = 0
    total: int = 0
    by_address: dict[str, int] = field(default_factory=dict)
    sending: int = 0
    hour: int = -1
    events_this_hour: int = 0
    same_error: sentry.Throttle = field(default_factory=sentry.Throttle)

    def admit_event(self, event: dict[str, Any], now: float) -> bool:
        """The same error at most 10 times an hour, all the game's events at most 200 an hour."""
        if not self.same_error.admit(event, now):
            return False
        hour = int(now // sentry.HOUR_S)
        if hour != self.hour:
            self.hour, self.events_this_hour = hour, 0
        self.events_this_hour += 1
        return self.events_this_hour <= GAME_EVENTS_PER_HOUR

    def admit(self, address: str, now: float) -> bool:
        window = int(now // WINDOW_S)
        if window != self.window:
            self.window, self.total, self.by_address = window, 0, {}
        count = self.by_address.get(address, 0)
        if count >= PER_ADDRESS or self.total >= IN_ALL:
            return False
        if count == 0 and len(self.by_address) >= ADDRESSES_KEPT:
            return False
        self.by_address[address] = count + 1
        self.total += 1
        return True


@dataclass
class Tunnel:
    limits: Limits = field(default_factory=Limits)
    session: aiohttp.ClientSession | None = None

    def client(self) -> aiohttp.ClientSession:
        if self.session is None or self.session.closed:
            self.session = aiohttp.ClientSession(timeout=TIMEOUT)
        return self.session


TUNNEL = web.AppKey("tunnel", Tunnel)


def _address(request: web.Request) -> str:
    """Behind Cloudflare's tunnel every request comes from this machine, and Cloudflare names the real address;
    from anywhere else that header is the client's own word, so the connection's address counts."""
    if request.remote in LOOPBACK:
        return request.headers.get("CF-Connecting-IP") or request.remote
    return request.remote or "?"


def _foreign(request: web.Request) -> bool:
    """A page of another site posting here (a browser always names its Origin on a POST)."""
    origin = request.headers.get("Origin")
    if origin is None:
        return False
    own = urlsplit(request.app[CONFIG].webapp_url)
    return origin.rstrip("/") != f"{own.scheme}://{own.netloc}"


def _user(request: web.Request) -> str | None:
    header = request.headers.get("Authorization", "")
    if not header.startswith("tma "):
        return None
    config = request.app[CONFIG]
    try:
        who = validate_init_data(header[4:], config.bot_token.get_secret_value())
    except InitDataError:
        return None
    return anon_id(config.analytics_salt, who.id)


async def _read(request: web.Request) -> bytes | None:
    """The body, or None when it is larger than MAX_BYTES (read no further than that)."""
    if request.content_length is not None and request.content_length > MAX_BYTES:
        return None
    body = b""
    while len(body) <= MAX_BYTES:
        chunk = await request.content.read(MAX_BYTES + 1 - len(body))
        if not chunk:
            break
        body += chunk
    return None if len(body) > MAX_BYTES else body


def rewrite(body: bytes, game: Dsn, user: str | None, limits: Limits | None = None) -> bytes | None:
    """The envelope as it goes to Sentry: for the game's project, cleaned; None when nothing in it is left to send
    (its events over their hourly limits). Raises ForeignDsn, BadEnvelope."""
    header, items = parse(body)
    if Dsn.parse(str(header.get("dsn", ""))) not in (game, PLACEHOLDER_DSN):
        raise ForeignDsn
    if not items or any(item.get("type") not in ITEM_TYPES for item, _ in items):
        raise BadEnvelope("only events and client reports")
    release = sentry.release()
    cleaned: list[Item] = []
    for item, raw in items:
        payload = json.dumps(json_object(raw), separators=(",", ":")).encode()
        if item["type"] == "event":
            event = clean_event(json_object(raw), user, release)
            if limits is not None and not limits.admit_event(event, time.monotonic()):
                continue
            payload = json.dumps(event, separators=(",", ":")).encode()
        cleaned.append((item, payload))
    if not any(item["type"] == "event" for item, _ in cleaned):
        return None
    kept = {key: value for key, value in header.items() if key in ("event_id", "sent_at", "sdk")}
    return serialize({**kept, "dsn": game.text}, cleaned)


async def _forward(tunnel: Tunnel, game: Dsn, envelope: bytes) -> web.Response:
    tunnel.limits.sending += 1
    try:
        async with tunnel.client().post(
            game.envelope_url,
            data=envelope,
            headers={"Content-Type": "application/x-sentry-envelope"},
            allow_redirects=False,
        ) as answer:
            text = await answer.text()
            passed = {
                name: answer.headers[name] for name in PASSED_HEADERS if name in answer.headers
            }
            return web.Response(status=answer.status, text=text, headers=passed)
    except (aiohttp.ClientError, TimeoutError):
        return web.Response(status=502)
    finally:
        tunnel.limits.sending -= 1


async def report(request: web.Request) -> web.StreamResponse:
    game = Dsn.parse(request.app[CONFIG].sentry_game_dsn)
    if game is None:
        raise web.HTTPNotFound
    if _foreign(request):
        return web.Response(status=403)
    tunnel = request.app[TUNNEL]
    if not tunnel.limits.admit(_address(request), time.monotonic()):
        return web.Response(status=429, headers={"Retry-After": str(WINDOW_S)})
    body = await _read(request)
    if body is None:
        return web.Response(status=413)
    try:
        envelope = rewrite(body, game, _user(request), tunnel.limits)
    except ForeignDsn:
        return web.Response(status=403)
    except BadEnvelope:
        return web.Response(status=400)
    if envelope is None:  # dropped here: the page's SDK hears «taken», as it would from Sentry
        return web.json_response({})
    if tunnel.limits.sending >= AT_ONCE:
        return web.Response(status=429, headers={"Retry-After": "5"})
    return await _forward(tunnel, game, envelope)


async def _close(app: web.Application) -> None:
    session = app[TUNNEL].session
    if session is not None:
        await session.close()


def add_routes(app: web.Application) -> None:
    app[TUNNEL] = Tunnel()
    app.router.add_post(PATH, report)
    app.on_cleanup.append(_close)
