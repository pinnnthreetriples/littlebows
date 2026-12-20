"""Analytics on in a test, its events kept here instead of sent (shop_bot/analytics.py): the `analytics_events`
fixture of tests/conftest.py."""

from collections.abc import Iterator
from dataclasses import dataclass, field
from typing import Any

import pytest
from pydantic import SecretStr

from shop_bot import analytics

SALT = SecretStr("salt-of-the-analytics-tests")


@dataclass
class Recorder:
    """Stands for posthog.Posthog: what `capture` was given."""

    events: list[dict[str, Any]] = field(default_factory=list)

    def capture(self, event: str, **kwargs: Any) -> None:
        self.events.append({"event": event, **kwargs})

    def names(self) -> list[str]:
        return [e["event"] for e in self.events]


def recording(monkeypatch: pytest.MonkeyPatch) -> Iterator[Recorder]:
    recorder = Recorder()
    monkeypatch.setattr(analytics.STATE, "client", recorder)
    monkeypatch.setattr(analytics.STATE, "salt", SALT)
    yield recorder
