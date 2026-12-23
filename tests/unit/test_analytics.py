"""shop_bot/analytics.py: off without a key or a salt; on, every event leaves under the anonymous ID, with no
person profile and no GeoIP, and `capture` never waits for the network."""

import logging
from typing import Any

import pytest
from posthog import Posthog
from pydantic import SecretStr

from shop_bot import analytics
from shop_bot.anon import anon_id
from shop_bot.config import Settings
from tests.analytics_capture import Recorder
from tests.handlers.harness import TEST_TOKEN

SALT = SecretStr("salt-of-the-analytics-tests")
PLAYER = 6123456789


@pytest.fixture(autouse=True)
def off_after(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(analytics.STATE, "client", None)
    monkeypatch.setattr(analytics.STATE, "salt", None)
    monkeypatch.setattr(analytics.STATE, "config", None)


def settings(**over: Any) -> Settings:
    return Settings(bot_token=TEST_TOKEN, **over)


def test_off_without_a_key() -> None:
    assert not analytics.setup(settings(analytics_salt=SALT))
    assert not analytics.on()
    analytics.capture(PLAYER, "game_ready", {})  # does nothing, raises nothing


def test_a_key_without_a_salt_stays_off(caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level(logging.WARNING):
        assert not analytics.setup(
            settings(posthog_key="phc_test", analytics_salt=SecretStr("short"))
        )
    assert not analytics.on()
    assert "ANALYTICS_SALT" in caplog.text


def test_on_the_client_goes_to_the_eu_without_geoip(monkeypatch: pytest.MonkeyPatch) -> None:
    made: dict[str, Any] = {}
    monkeypatch.setattr(
        analytics, "Posthog", lambda key, **kw: made.update(key=key, **kw) or object()
    )
    assert analytics.setup(settings(posthog_key=" phc_test ", analytics_salt=SALT))
    assert made["key"] == "phc_test"
    assert made["host"] == "https://eu.i.posthog.com"
    assert made["disable_geoip"] is True
    assert made["enable_exception_autocapture"] is False


def test_the_real_client_sends_the_anonymous_id_and_no_profile(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """PostHog's own client, its sending off: what it would send, as its before_send hook sees it."""
    seen: list[dict[str, Any]] = []

    def keep(event: dict[str, Any]) -> dict[str, Any]:
        seen.append(event)
        return event

    client = Posthog("phc_test", host="https://eu.i.posthog.com", send=False, before_send=keep)
    monkeypatch.setattr(analytics.STATE, "client", client)
    monkeypatch.setattr(analytics.STATE, "salt", SALT)
    try:
        analytics.capture(PLAYER, "scene_view", {"scene": "home"})
    finally:
        client.shutdown()
    [event] = seen
    assert event["distinct_id"] == anon_id(SALT, PLAYER)
    assert event["properties"]["scene"] == "home"
    assert event["options"] == {"process_person_profile": False}
    assert event["properties"]["$geoip_disable"] is True
    assert str(PLAYER) not in repr(event)


def test_an_admin_sends_nothing(monkeypatch: pytest.MonkeyPatch) -> None:
    """Neither one of .env nor one added in the bot, whom the config remembers."""
    sent = Recorder()
    monkeypatch.setattr(analytics, "Posthog", lambda *a, **kw: sent)
    config = settings(posthog_key="phc_test", analytics_salt=SALT, admin_ids=(42,))
    assert analytics.setup(config)
    for admins, expected in ((None, 2), (frozenset({43}), 1)):  # None: not read yet
        config.admin_cache.ids = admins
        sent.events.clear()
        for user_id in (42, 43, PLAYER):
            analytics.capture(user_id, "game_ready", {})
        assert len(sent.events) == expected
    assert sent.events[0]["distinct_id"] == anon_id(SALT, PLAYER)


def test_a_failing_client_never_breaks_the_caller(monkeypatch: pytest.MonkeyPatch) -> None:
    class Broken:
        def capture(self, *a: Any, **kw: Any) -> None:
            raise RuntimeError("queue full")

    monkeypatch.setattr(analytics.STATE, "client", Broken())
    monkeypatch.setattr(analytics.STATE, "salt", SALT)
    analytics.capture(PLAYER, "game_ready", {})


def test_shutdown_sends_what_is_queued_and_turns_off(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []

    class Client:
        def flush(self, timeout_seconds: float) -> None:
            calls.append(f"flush {timeout_seconds}")

        def shutdown(self) -> None:
            calls.append("shutdown")

    monkeypatch.setattr(analytics.STATE, "client", Client())
    analytics.shutdown()
    analytics.shutdown()  # twice: the second does nothing
    assert calls == [f"flush {analytics.SHUTDOWN_TIMEOUT_S}", "shutdown"]
    assert not analytics.on()
