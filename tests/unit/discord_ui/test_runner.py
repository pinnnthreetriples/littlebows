import asyncio
import logging
from typing import Any
from unittest.mock import MagicMock

import pytest
from pydantic import SecretStr

from shop_bot.discord_ui.runner import start_discord


class FakeClient:
    def __init__(self, fail: bool = False, close_fails: bool = False) -> None:
        self.fail = fail
        self.close_fails = close_fails
        self.started_with: str | None = None
        self.closed = asyncio.Event()

    async def start(self, token: str) -> None:
        self.started_with = token
        if self.fail:
            raise RuntimeError("improper token")
        await self.closed.wait()

    async def close(self) -> None:
        self.closed.set()
        if self.close_fails:
            raise RuntimeError("close")


def config(token: str | None) -> Any:
    return MagicMock(discord_bot_token=SecretStr(token) if token else None)


def factory(client: FakeClient) -> Any:
    return lambda *_: client


async def test_off_without_a_token() -> None:
    assert start_discord(config(None), MagicMock(), factory=factory(FakeClient())) is None


async def test_start_then_stop() -> None:
    client = FakeClient()
    handle = start_discord(config("tok"), MagicMock(), factory=factory(client))
    assert handle is not None
    await asyncio.sleep(0)
    assert client.started_with == "tok"
    await handle.stop()
    assert handle.task.done() and client.closed.is_set()


async def test_start_failure_is_logged_not_raised(caplog: pytest.LogCaptureFixture) -> None:
    client = FakeClient(fail=True)
    with caplog.at_level(logging.ERROR):
        handle = start_discord(config("tok"), MagicMock(), factory=factory(client))
        assert handle is not None
        await handle.task
    assert "Telegram bot keeps working" in caplog.text
    await handle.stop()


async def test_close_failure_is_logged(caplog: pytest.LogCaptureFixture) -> None:
    client = FakeClient(close_fails=True)
    handle = start_discord(config("tok"), MagicMock(), factory=factory(client))
    assert handle is not None
    with caplog.at_level(logging.ERROR):
        await handle.stop()
    assert "closing the client failed" in caplog.text


async def test_factory_failure_is_logged(caplog: pytest.LogCaptureFixture) -> None:
    def broken(*_: object) -> FakeClient:
        raise RuntimeError("no")

    with caplog.at_level(logging.ERROR):
        assert start_discord(config("tok"), MagicMock(), factory=broken) is None  # type: ignore[arg-type]
    assert "could not build" in caplog.text


async def test_telegram_bot_reaches_the_factory() -> None:
    seen: list[object] = []
    client = FakeClient()

    def build(config: object, sessionmaker: object, bot: object) -> FakeClient:
        seen.append(bot)
        return client

    bot = MagicMock()
    handle = start_discord(config("tok"), MagicMock(), bot, build)  # type: ignore[arg-type]
    assert handle is not None and seen == [bot]
    await handle.stop()
