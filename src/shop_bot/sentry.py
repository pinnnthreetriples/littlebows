"""Error reports to Sentry: unhandled errors of the bot's handlers, of its background jobs and of the web API.

Off unless SENTRY_DSN is set. What leaves the server is only what explains an error, never who the player is:
- an event for every ERROR log line (they all mean «something broke», logged with their traceback) and for
  every exception a handler raises; nothing at INFO, no breadcrumbs, no Sentry Logs, no tracing;
- no variables of the stack frames, no cookies, no headers but the content type, no bodies, no query;
- the user only as the anonymous ID of shop_bot/anon.py (none without ANALYTICS_SALT);
- every text of the event masked before it is sent: bot tokens, numbers of 5 digits or more (Telegram IDs,
  and SQL parameters that may be IDs), @usernames;
- the release is the deployed commit (src/shop_bot/REVISION, written by `git archive`), the environment
  SENTRY_ENVIRONMENT.
The SDK sends from a thread of its own: an event never waits on the network inside the event loop."""

import logging
import re
import threading
import time
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import Any

import sentry_sdk
from aiogram import BaseMiddleware
from aiogram.types import TelegramObject, User
from sentry_sdk.integrations.logging import LoggingIntegration
from sentry_sdk.utils import BadDsn

from shop_bot.anon import MIN_SALT, anon_id
from shop_bot.config import Settings
from shop_bot.redact import mask

logger = logging.getLogger(__name__)
REVISION = Path(__file__).with_name("REVISION")
# any run of 5 or more digits, wherever it stands (before a full stop, after "id_", URL-encoded as "%3A123456789")
NUMBER = re.compile(r"(?<!\d)\d{5,}(?!\d)")
HANDLE = re.compile(r"(?<![\w/])@[A-Za-z]\w{3,}")
# the values a library prints with its error: SQLAlchemy's "[parameters: (…, 'Ivan', 'ivan_x')]", pydantic's
# "input_value='…'": names and texts no mask of numbers can catch
VALUES = re.compile(r"\[parameters: [^\n]*\]|input_value=(?:'[^'\n]*'|\"[^\"\n]*\"|[^,\]\n]*)")
SCRUBBED = ("<number>", "@<user>", "<values hidden>")
# ids and times the SDK writes itself: hex or ISO, never a user's, and Sentry needs them exact
EXACT = frozenset(
    {"event_id", "trace_id", "span_id", "parent_span_id", "timestamp", "start_timestamp"}
)

# The same error (its log template, or its exception's type) at most this many times an hour: a background job that
# fails every few seconds must not use up the month's quota (5 000 errors on Sentry's free plan) in an evening.
SAME_ERROR_PER_HOUR = 10
HOUR_S = 3600

Handler = Callable[[TelegramObject, dict[str, Any]], Awaitable[Any]]


def _dict(value: object) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}


class Throttle:
    """At most SAME_ERROR_PER_HOUR events an hour per error. An error is its log template (or, for the game, its
    message), the type of its exception and the function it was raised in. Events come from several threads."""

    MAX_KEYS = 1000  # distinct errors in one hour; a new one past that is dropped (a flood of preformatted texts)

    def __init__(self) -> None:
        self.hour = -1
        self.counts: dict[str, int] = {}
        self.lock = threading.Lock()

    @staticmethod
    def key(event: dict[str, Any]) -> str:
        """Any shape: the game's events are the page's own JSON (webapp/tunnel.py)."""
        logentry = _dict(event.get("logentry"))
        values = _dict(event.get("exception")).get("values")
        error = _dict(values[-1]) if isinstance(values, list) and values else {}
        frames = _dict(error.get("stacktrace")).get("frames")
        top = _dict(frames[-1]) if isinstance(frames, list) and frames else {}
        message = str(logentry.get("message") or "") or str(error.get("value", ""))[:120]
        where = f"{top.get('module') or top.get('filename', '')}:{top.get('function', '')}"
        return f"{message}|{error.get('type', '')}|{where}"

    def admit(self, event: dict[str, Any], now: float) -> bool:
        key = self.key(event)
        hour = int(now // HOUR_S)
        with self.lock:
            if hour != self.hour:
                self.hour, self.counts = hour, {}
            if key not in self.counts and len(self.counts) >= self.MAX_KEYS:
                return False
            self.counts[key] = self.counts.get(key, 0) + 1
            return self.counts[key] <= SAME_ERROR_PER_HOUR


THROTTLE = Throttle()

# aiogram logs every failed getUpdates at ERROR and retries by itself within seconds (a dropped connection of the
# Bot API server, ServerDisconnectedError). One such failure is a WARNING; only a run of them is an outage worth
# a report. A failure more than OUTAGE_GAP_S after the previous one starts a new run.
OUTAGE_AFTER = 10
OUTAGE_GAP_S = 300
POLLING_FAILED = "Failed to fetch updates - %s: %s"


class PollingHiccups(logging.Filter):
    """On aiogram's dispatcher logger: the first OUTAGE_AFTER - 1 failures of a run are logged as WARNING (no
    report), the rest stay ERROR."""

    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        super().__init__()
        self.clock = clock
        self.run = 0
        self.last = -float("inf")
        self.lock = threading.Lock()

    def filter(self, record: logging.LogRecord) -> bool:
        if record.msg != POLLING_FAILED or record.levelno < logging.ERROR:
            return True
        now = self.clock()
        with self.lock:
            self.run = self.run + 1 if now - self.last <= OUTAGE_GAP_S else 1
            self.last = now
            run = self.run
        if run < OUTAGE_AFTER:
            record.levelno, record.levelname = logging.WARNING, "WARNING"
        return True


HICCUPS = PollingHiccups()


def release() -> str | None:
    """The deployed commit; None in a checkout (the file still holds git's placeholder)."""
    try:
        text = REVISION.read_text(encoding="utf-8").strip()
    except OSError:
        return None
    return text if re.fullmatch(r"[0-9a-f]{40}", text) else None


def scrub_text(text: str) -> str:
    text = VALUES.sub(SCRUBBED[2], mask(text))
    return HANDLE.sub(SCRUBBED[1], NUMBER.sub(SCRUBBED[0], text))


def _scrub(value: Any) -> Any:
    if isinstance(value, str):
        return scrub_text(value)
    if isinstance(value, dict):
        return {key: item if key in EXACT else _scrub(item) for key, item in value.items()}
    if isinstance(value, list | tuple):
        return [_scrub(item) for item in value]
    return value


def before_send(event: Any, _hint: Any) -> Any:
    """Every text of the event masked; the user (the anonymous ID) and the release kept as they are. None (not
    sent) for the eleventh copy of the same error within the hour."""
    if not THROTTLE.admit(event, time.monotonic()):
        return None
    return scrub(event)


def scrub(event: dict[str, Any]) -> dict[str, Any]:
    """Every text of the event masked, the user cut to its ID; also for the game's events (webapp/tunnel.py)."""
    user, release_ = event.pop("user", None), event.pop("release", None)
    # none are recorded (max_breadcrumbs=0), but the SDK's own start may leave one (its `git rev-parse`)
    event.pop("breadcrumbs", None)
    logentry = event.get("logentry")
    if isinstance(logentry, dict):
        # the template groups the reports; its arguments may name a user, the masked text is enough
        logentry.pop("params", None)
    event = _scrub(event)
    if user and isinstance(user, dict) and "id" in user:
        event["user"] = {"id": user["id"]}
    if release_:
        event["release"] = release_
    return event


def options(config: Settings) -> dict[str, Any]:
    return {
        "dsn": config.sentry_dsn.strip(),
        "release": release(),
        "environment": config.sentry_environment,
        "server_name": "littlebows",
        "integrations": [
            LoggingIntegration(level=None, event_level=logging.ERROR, breadcrumb_level=None)
        ],
        "max_breadcrumbs": 0,
        "traces_sample_rate": None,
        "auto_session_tracking": False,
        "max_request_body_size": "never",
        "data_collection": {
            "user_info": False,
            "cookies": {"mode": "off"},
            "http_headers": {"request": {"mode": "allowlist", "terms": ["content-type"]}},
            "http_bodies": [],
            "url_query_params": {"mode": "off"},
            "stack_frame_variables": False,
            "database_query_data": False,
        },
        "before_send": before_send,
        "before_send_log": lambda _log, _hint: None,
    }


def setup(config: Settings) -> bool:
    """Starts the reports when SENTRY_DSN is set; True when on. A malformed DSN is logged and leaves them off:
    a typo in .env never stops the bot."""
    if not config.sentry_dsn.strip():
        return False
    salt = config.analytics_salt
    if salt is not None and len(salt.get_secret_value()) < MIN_SALT:
        logger.warning(
            "ANALYTICS_SALT is shorter than %d characters: reports carry no user", MIN_SALT
        )
    try:
        sentry_sdk.init(**options(config))
    except BadDsn as error:
        logger.error("SENTRY_DSN is malformed, error reports stay off: %s", error)
        return False
    logging.getLogger("aiogram.dispatcher").addFilter(HICCUPS)
    return True


def flush() -> None:
    """At the end of the process: what is queued goes out (at most 2 s)."""
    if sentry_sdk.is_initialized():
        sentry_sdk.flush(timeout=2)


def set_user(config: Settings, user_id: int) -> None:
    """The anonymous user of the current request or update (its own scope: no other request sees it)."""
    if sentry_sdk.is_initialized() and (anon := anon_id(config.analytics_salt, user_id)):
        sentry_sdk.set_user({"id": anon})


class SentryScope(BaseMiddleware):
    """Every update in a scope of its own, with its anonymous user. aiogram logs a handler's exception
    outside the middlewares, where the user is gone, so it is reported here (Sentry's dedupe drops the
    log line's copy of the same exception)."""

    def __init__(self, config: Settings) -> None:
        self.config = config

    async def __call__(self, handler: Handler, event: TelegramObject, data: dict[str, Any]) -> Any:
        with sentry_sdk.isolation_scope():
            user: User | None = data.get("event_from_user")
            if user is not None:
                set_user(self.config, user.id)
            try:
                return await handler(event, data)
            except Exception:
                sentry_sdk.capture_exception()
                raise
