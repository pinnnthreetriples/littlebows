"""POST /report: the game's error reports go to Sentry through this server (Sentry's `tunnel`).

Sentry does not take reports from Russian addresses, and the players are there; the server is not. The page's
Sentry SDK sends its envelopes (https://develop.sentry.dev/sdk/foundations/transport/envelopes/) here, and they
are sent on to the game's project, SENTRY_GAME_DSN, and nowhere else:
- the page carries no Sentry key: its DSN is the placeholder below. The envelope's header is rewritten to the real
  DSN, and an envelope naming any other DSN is refused;
- only error events and the SDK's client reports pass (no sessions, replays, attachments, spans);
- every event is cleaned like the bot's own (shop_bot/sentry.py): no page address with Telegram's data in its
  #fragment, no headers but the browser's name, no breadcrumbs, numbers and @usernames masked; the user only as
  the anonymous ID, when the page sends its Telegram sign-in (`Authorization: tma …`); the release is the server's;
- at most 64 KiB an envelope, 20 a minute from one address, 300 a minute in all, 8 on their way at once;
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
ITEM_TYPES = frozenset({"event", "client_report"})
PASSED_HEADERS = ("Retry-After", "X-Sentry-Rate-Limits")
TIMEOUT = aiohttp.ClientTimeout(total=10)


@dataclass(frozen=True)
class Dsn:
    scheme: str
    host: str
    key: str
    project: str

    @classmethod
    def parse(cls, raw: str) -> "Dsn | None":
        try:
            url = urlsplit(raw.strip())
            port = url.port
        except ValueError:
            return None
        project = url.path.rstrip("/").rsplit("/", 1)[-1]
        if url.scheme not in ("http", "https") or not url.hostname or not url.username:
            return None
        if not project.isdigit():
            return None
        host = url.hostname + (f":{port}" if port else "")
        return cls(url.scheme, host, url.username, project)

    @property
    def text(self) -> str:
        return f"{self.scheme}://{self.key}@{self.host}/{self.project}"

    @property
    def envelope_url(self) -> str:
        return f"{self.scheme}://{self.host}/api/{self.project}/envelope/"


PLACEHOLDER_DSN = Dsn.parse(PLACEHOLDER)


class BadEnvelope(ValueError):
    pass


class ForeignDsn(Exception):
    pass


Item = tuple[dict[str, Any], bytes]


def _json_object(raw: bytes) -> dict[str, Any]:
    try:
        value = json.loads(raw)
    except (ValueError, UnicodeDecodeError) as error:
        raise BadEnvelope("not JSON") from error
    if not isinstance(value, dict):
        raise BadEnvelope("not a JSON object")
    return value


def _payload(body: bytes, at: int, length: object) -> tuple[bytes, int]:
    """An item's payload from `at` and where the next item starts: `length` bytes, or up to the newline."""
    if length is None:
        end = body.find(b"\n", at)
        end = len(body) if end < 0 else end
        return body[at:end], end + 1
    if not isinstance(length, int) or isinstance(length, bool) or not 0 <= length <= len(body) - at:
        raise BadEnvelope("a wrong item length")
    end = at + length
    return body[at:end], end + 1 if body[end : end + 1] == b"\n" else end


def parse(body: bytes) -> tuple[dict[str, Any], list[Item]]:
    """The envelope's header and its items (header, payload), as the spec lays them out."""
    end = body.find(b"\n")
    header = _json_object(body if end < 0 else body[:end])
    items: list[Item] = []
    at = len(body) if end < 0 else end + 1
    while at < len(body):
        end = body.find(b"\n", at)
        if end < 0:
            raise BadEnvelope("an item header without its payload")
        item = _json_object(body[at:end])
        payload, at = _payload(body, end + 1, item.get("length"))
        items.append((item, payload))
    return header, items


def serialize(header: dict[str, Any], items: list[Item]) -> bytes:
    parts = [json.dumps(header, separators=(",", ":")).encode()]
    for item, payload in items:
        parts.append(json.dumps({**item, "length": len(payload)}, separators=(",", ":")).encode())
        parts.append(payload)
    return b"\n".join(parts) + b"\n"


def clean_event(event: dict[str, Any], user: str | None, release: str | None) -> dict[str, Any]:
    """What the page's event may say: the error, the browser, the page's path; nothing about the player."""
    request = event.pop("request", None)
    for key in ("breadcrumbs", "user", "extra"):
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
    if release and not event.get("release"):
        event["release"] = release
    return event


@dataclass
class Limits:
    """Envelopes per address and in all, counted per minute (each minute's counts start from zero)."""

    window: int = 0
    total: int = 0
    by_address: dict[str, int] = field(default_factory=dict)
    sending: int = 0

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
    # behind Cloudflare's tunnel every request comes from 127.0.0.1; Cloudflare names the real address
    return request.headers.get("CF-Connecting-IP") or request.remote or "?"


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


def rewrite(body: bytes, game: Dsn, user: str | None) -> bytes:
    """The envelope as it goes to Sentry: for the game's project, cleaned. Raises ForeignDsn, BadEnvelope."""
    header, items = parse(body)
    if Dsn.parse(str(header.get("dsn", ""))) not in (game, PLACEHOLDER_DSN):
        raise ForeignDsn
    if not items or any(item.get("type") not in ITEM_TYPES for item, _ in items):
        raise BadEnvelope("only events and client reports")
    release = sentry.release()
    cleaned: list[Item] = []
    for item, payload in items:
        if item["type"] == "event":
            event = clean_event(_json_object(payload), user, release)
            payload = json.dumps(event, separators=(",", ":")).encode()
        cleaned.append((item, payload))
    kept = {key: value for key, value in header.items() if key in ("event_id", "sent_at", "sdk")}
    return serialize({**kept, "dsn": game.text}, cleaned)


async def _forward(tunnel: Tunnel, game: Dsn, envelope: bytes) -> web.Response:
    tunnel.limits.sending += 1
    try:
        async with tunnel.client().post(
            game.envelope_url,
            data=envelope,
            headers={"Content-Type": "application/x-sentry-envelope"},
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
    tunnel = request.app[TUNNEL]
    if not tunnel.limits.admit(_address(request), time.monotonic()):
        return web.Response(status=429, headers={"Retry-After": str(WINDOW_S)})
    body = await _read(request)
    if body is None:
        return web.Response(status=413)
    try:
        envelope = rewrite(body, game, _user(request))
    except ForeignDsn:
        return web.Response(status=403)
    except BadEnvelope:
        return web.Response(status=400)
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
