"""Fixtures of the Discord payment tests (see pay_fakes.py)."""

from collections.abc import Iterator

import pytest

from shop_bot.services import checkout, messenger
from tests.unit.discord_ui.pay_fakes import FakeProvider, FakeSender


@pytest.fixture
def provider(monkeypatch: pytest.MonkeyPatch) -> FakeProvider:
    fake = FakeProvider()
    monkeypatch.setattr(checkout, "heleket", lambda _config: fake)
    return fake


@pytest.fixture
def sender() -> Iterator[FakeSender]:
    fake = FakeSender()
    messenger.set_discord(fake)
    yield fake
    messenger.set_discord(None)
