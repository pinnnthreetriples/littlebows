"""Product analytics: events to PostHog (EU), sent from the server only.

The page has no PostHog script: the game posts its events to /api/events (webapp/events.py), which checks
them against its list and calls `capture`; the server adds its own: an invoice opened or paid, the bot's /start
(`came_from`: the tag of the link that brought the player) and every screen of the bot a button opens. Every
event carries the player's anonymous ID (shop_bot/anon.py), never his Telegram ID, name or address, and
creates no person profile in PostHog (anonymous events: trends, funnels, retention and paths work on them).
GeoIP is off. The admins' own events are never sent: they only check the shop. The client queues the events and
sends them from its own thread: `capture` never waits for the network. Off (every call does nothing) until both
POSTHOG_KEY and ANALYTICS_SALT are set."""

import logging
import re
from collections.abc import Callable, Mapping
from datetime import datetime
from functools import partial
from typing import Protocol

from posthog import Posthog
from pydantic import SecretStr

from shop_bot.anon import anon_id
from shop_bot.config import Settings
from shop_bot.db.models.invoices import Invoice

logger = logging.getLogger(__name__)

Value = str | int | bool
# what PostHog keeps of an event: no person profile (only lifecycle insights need one)
OPTIONS = {"process_person_profile": False}
SHUTDOWN_TIMEOUT_S = 5
# the tag of a /start link as a source (t.me/<bot>?start=<tag>): an ad, a channel, a post
TAG = re.compile(r"[a-z][a-z0-9_-]{0,31}")
ID_LIKE = re.compile(r"\d{5}")  # a run of 5 digits could be part of someone's Telegram ID


class Commits(Protocol):
    """A unit of work (repos/uow.py): what it runs once its writes are committed."""

    def after_commit(self, action: Callable[[], None]) -> None: ...


class _State:
    client: Posthog | None = None
    salt: SecretStr | None = None
    config: Settings | None = None  # who the admins are


STATE = _State()


def on() -> bool:
    return STATE.client is not None


def setup(config: Settings) -> bool:
    """True when events are sent: a PostHog project key and a salt long enough for anonymous IDs."""
    key = config.posthog_key.strip()
    if not key:
        return False
    if anon_id(config.analytics_salt, 0) is None:
        logger.warning(
            "Analytics: POSTHOG_KEY is set but ANALYTICS_SALT is missing or short, so nothing is sent"
        )
        return False
    STATE.client = Posthog(
        key,
        host=config.posthog_host,
        disable_geoip=True,
        enable_exception_autocapture=False,
        timeout=10,
    )
    STATE.salt = config.analytics_salt
    STATE.config = config
    return True


def _of_admin(user_id: int) -> bool:
    """An admin of .env, or of the table as services/admins.py remembers it (main.py reads it
    at the start, every request after a change)."""
    config = STATE.config
    if config is None:
        return False
    return user_id in config.admin_ids or user_id in (config.admin_cache.ids or ())


def capture(
    user_id: int, event: str, properties: Mapping[str, Value], at: datetime | None = None
) -> None:
    """Queues one event of the player `user_id`; returns at once. Off, or an admin: does nothing."""
    client = STATE.client
    distinct = anon_id(STATE.salt, user_id)
    if client is None or distinct is None or _of_admin(user_id):
        return
    try:
        client.capture(
            event,
            distinct_id=distinct,
            properties=dict(properties),
            timestamp=at,
            disable_geoip=True,
            options=OPTIONS,
        )
    except Exception as e:  # analytics never breaks what the player does
        logger.exception("Analytics: %s was not queued: %s", event, e)


def on_commit(uow: Commits, user_id: int, event: str, properties: Mapping[str, Value]) -> None:
    """`capture` once `uow` commits: an event of a write that is rolled back is never sent."""
    uow.after_commit(partial(capture, user_id, event, dict(properties)))


def source_of(start: str | None) -> str:
    """What brought the player, from the tag his first /start carried (users.source): «none» without
    one, the tag itself (lower case: a letter, then up to 31 letters, digits, «_» or «-», no 5 digits in a
    row), «other» for anything else, so free text or an ID (`ref_123456789`) never leaves the server."""
    tag = (start or "").strip().lower()
    if not tag:
        return "none"
    return tag if TAG.fullmatch(tag) and not ID_LIKE.search(tag) else "other"


def invoice_event(event: str, invoice: Invoice) -> None:
    """An invoice opened or paid: what, how, how much; never who (the buyer is his anonymous ID)."""
    props: dict[str, Value] = {
        "kind": invoice.kind,
        "method": invoice.method,
        "stars": invoice.stars,
        "cents": invoice.cents,
        "discount_pct": invoice.discount_pct,
        "source": "server",
    }
    capture(invoice.user_id, event, props)


def shutdown() -> None:
    """Sends what is queued (a few seconds at most) and stops the client's thread: at the bot's stop."""
    client, STATE.client = STATE.client, None
    if client is not None:
        client.flush(timeout_seconds=SHUTDOWN_TIMEOUT_S)
        client.shutdown()
