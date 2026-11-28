"""Fixtures of the Discord tests: the payment fakes (see pay_fakes.py), no leaked video sender."""

from collections.abc import Iterator

import pytest

from shop_bot.services import checkout, discord_video, messenger
from tests.unit.discord_ui.pay_fakes import FakeProvider, FakeSender


@pytest.fixture(autouse=True)
def no_sender() -> Iterator[None]:
    yield
    discord_video.set_sender(None)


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
