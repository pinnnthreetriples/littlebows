"""Sentry with a transport that keeps the events instead of sending them, for the tests of error reports."""

import json
import logging
from collections.abc import Iterator
from typing import Any

import pytest
import sentry_sdk
from pydantic import SecretStr
from sentry_sdk.envelope import Envelope
from sentry_sdk.transport import Transport

from shop_bot import sentry
from shop_bot.config import Settings
from tests.handlers.harness import TEST_TOKEN

SALT = SecretStr("s3cret-salt-of-the-tests")


class Capture(Transport):
    def __init__(self, options: Any = None) -> None:
        super().__init__(options)
        self.events: list[dict[str, Any]] = []

    def capture_envelope(self, envelope: Envelope) -> None:
        for item in envelope.items:
            if item.type == "event":
                self.events.append(json.loads(item.get_bytes()))


def settings(dsn: str = "https://key@o1.ingest.sentry.io/42") -> Settings:
    return Settings(
        bot_token=TEST_TOKEN, sentry_dsn=dsn, analytics_salt=SALT, sentry_environment="test"
    )


def capturing(monkeypatch: pytest.MonkeyPatch) -> Iterator[Capture]:
    """For the fixture `sentry_events` (tests/conftest.py)."""
    monkeypatch.setattr(sentry, "THROTTLE", sentry.Throttle())
    transport = Capture()
    sentry_sdk.init(**{**sentry.options(settings()), "transport": transport})
    yield transport
    switch_off()


def switch_off() -> None:
    """Sentry as before any test turned it on: no client at all (is_initialized() is False again), and no
    polling filter left on aiogram's logger by `sentry.setup` (its real clock turned the next test's drops into
    warnings, whatever that test's own filter said: a test that ran after it at random failed)."""
    sentry_sdk.get_client().close()
    sentry_sdk.get_global_scope().set_client(None)
    logging.getLogger("aiogram.dispatcher").removeFilter(sentry.HICCUPS)
