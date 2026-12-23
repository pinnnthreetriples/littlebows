"""The Stars bot starts while Telegram does not answer: it is tried again until it listens. On
2026-11-19 one «Bad Gateway» at the start left the shop without Stars payments for eight days."""

import asyncio
from collections.abc import Callable
from typing import Any

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramServerError
from aiogram.methods import GetMe, GetUpdates
from aiogram.utils.backoff import BackoffConfig
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot import main
from tests.handlers.harness import ADMIN_ID, RecordingSession
from tests.unit.stars_fakes import CONFIG, recording_bot, sent

STARS_TOKEN = "2:stars"  # noqa: S105 - a fake test token


class Flaky(RecordingSession):
    """Telegram answers getMe with an error `failures` times, then as usual."""

    def __init__(self, failures: int) -> None:
        super().__init__()
        self.failures = failures
        self.polled = 0

    async def make_request(self, bot: Bot, method: Any, timeout: int | None = None) -> Any:
        if isinstance(method, GetMe) and self.failures > 0:
            self.failures -= 1
            raise TelegramServerError(method=method, message="Bad Gateway")
        if isinstance(method, GetUpdates):
            self.polled += 1
            await asyncio.sleep(0.01)
            return []
        return await super().make_request(bot, method, timeout)


@pytest.fixture(autouse=True)
def fast(monkeypatch: pytest.MonkeyPatch) -> None:
    quick = BackoffConfig(min_delay=0.001, max_delay=0.002, factor=2, jitter=0)
    monkeypatch.setattr(main, "STARS_RETRY", quick, raising=False)


async def _until(done: Callable[[], bool]) -> None:
    async with asyncio.timeout(5):
        while not done():
            await asyncio.sleep(0.005)


async def test_one_failed_start_does_not_leave_the_shop_without_stars(
    sessionmaker: async_sessionmaker,
) -> None:
    shop, session = recording_bot(), Flaky(failures=1)
    stars = main.build_stars(CONFIG, sessionmaker, sessionmaker, shop)
    await stars.attach(Bot(STARS_TOKEN, session=session))
    await _until(lambda: session.polled > 0)
    assert stars.listening
    assert sent(shop, ADMIN_ID) == []  # over in seconds: nothing to tell
    await stars.close()


async def test_a_long_silence_is_told_to_the_admins_once_and_so_is_its_end(
    sessionmaker: async_sessionmaker,
) -> None:
    shop, session = recording_bot(), Flaky(failures=10_000)
    stars = main.build_stars(CONFIG, sessionmaker, sessionmaker, shop)
    await stars.attach(Bot(STARS_TOKEN, session=session))
    await _until(lambda: len(sent(shop, ADMIN_ID)) > 0)
    tries = session.failures
    await _until(lambda: session.failures < tries - 5)
    assert not stars.listening
    [told] = sent(shop, ADMIN_ID)
    assert "Bad Gateway" in told
    session.failures = 0
    await _until(lambda: session.polled > 0)
    assert stars.listening
    assert len(sent(shop, ADMIN_ID)) == 2
    await stars.close()


async def test_closing_the_shop_stops_the_tries(sessionmaker: async_sessionmaker) -> None:
    session = Flaky(failures=10_000)
    stars = main.build_stars(CONFIG, sessionmaker, sessionmaker, recording_bot())
    await stars.attach(Bot(STARS_TOKEN, session=session))
    await _until(lambda: session.failures < 10_000)
    await stars.close()
    left = session.failures
    await asyncio.sleep(0.02)
    assert session.failures == left


async def test_a_shop_without_a_stars_bot_has_nothing_to_listen_to(
    sessionmaker: async_sessionmaker,
) -> None:
    assert main.build_stars(CONFIG, sessionmaker, sessionmaker, recording_bot()).listening
