"""Product analytics: events to PostHog (EU), sent from the server only.

The page has no PostHog script: the game posts its events to /api/events (webapp/events.py), which checks
them against its list and calls `capture`; the server adds its own (an invoice opened, an invoice paid). Every
event carries the player's anonymous ID (shop_bot/anon.py), never his Telegram ID, name or address, and
creates no person profile in PostHog (anonymous events: trends, funnels, retention and paths work on them).
GeoIP is off. The client queues the events and sends them from its own thread: `capture` never waits for the
network. Off (every call does nothing) until both POSTHOG_KEY and ANALYTICS_SALT are set."""

import logging
from collections.abc import Mapping
from datetime import datetime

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


class _State:
    client: Posthog | None = None
    salt: SecretStr | None = None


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
    return True


def capture(
    user_id: int, event: str, properties: Mapping[str, Value], at: datetime | None = None
) -> None:
    """Queues one event of the player `user_id`; returns at once. Off: does nothing."""
    client = STATE.client
    distinct = anon_id(STATE.salt, user_id)
    if client is None or distinct is None:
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
