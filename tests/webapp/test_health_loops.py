"""The endless loops as /healthz sees them: the background job and the video dispatcher."""

import asyncio
import time
from collections.abc import Awaitable, Callable

import pytest
from aiogram import Bot, Dispatcher
from aiohttp.test_utils import TestClient, TestServer
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.services import heartbeat, jobs, video_dispatch
from shop_bot.services.heartbeat import Heartbeat
from shop_bot.webapp import health
from shop_bot.webapp.server import build_app

LOOPS = [("jobs", heartbeat.JOBS), ("videos", heartbeat.VIDEOS)]
PATIENCE = 30  # only a guard against a hang


@pytest.fixture(autouse=True)
def no_beats_of_other_tests(monkeypatch: pytest.MonkeyPatch) -> None:
    for _, beat in LOOPS:
        monkeypatch.setattr(beat, "at", None)


@pytest.mark.parametrize(("part", "beat"), LOOPS)
async def test_a_loop_is_healthy_while_its_beat_is_fresh(
    sessionmaker: async_sessionmaker,
    config: Settings,
    bot: Bot,
    monkeypatch: pytest.MonkeyPatch,
    part: str,
    beat: Heartbeat,
) -> None:
    dp = Dispatcher()
    app = build_app(config, sessionmaker, bot, dp=dp)
    async with TestClient(TestServer(app)) as web:
        await dp.emit_startup()

        async def answer() -> tuple[int, bool, bool]:
            got = await web.get("/healthz")
            parts = await got.json()
            return got.status, parts["ok"], parts[part]

        assert await answer() == (200, True, True)  # just started, no turn yet
        now = time.monotonic()
        for _, other in LOOPS:
            monkeypatch.setattr(other, "at", now)
        monkeypatch.setattr(app[health.POLLING], "since", now - beat.limit * 2)
        monkeypatch.setattr(beat, "at", now - beat.limit + PATIENCE)
        assert await answer() == (200, True, True)  # a long turn
        monkeypatch.setattr(beat, "at", now - beat.limit - 1)
        assert await answer() == (503, False, False)  # died or hangs
        monkeypatch.setattr(beat, "at", None)
        assert await answer() == (503, False, False)  # never began


def _job(bot: Bot, maker: async_sessionmaker, config: Settings) -> Awaitable[None]:
    return jobs.run_forever(bot, maker, config)


def _videos(bot: Bot, maker: async_sessionmaker, config: Settings) -> Awaitable[None]:
    return video_dispatch.forever(bot, maker, config, asyncio.Event())


@pytest.mark.parametrize(
    ("module", "step", "loop", "beat"),
    [
        (jobs, "tick", _job, heartbeat.JOBS),
        (video_dispatch, "_items", _videos, heartbeat.VIDEOS),
    ],
)
@pytest.mark.parametrize("hangs", [False, True])
async def test_a_loop_that_fails_beats_and_one_that_hangs_does_not(
    sessionmaker: async_sessionmaker,
    config: Settings,
    bot: Bot,
    monkeypatch: pytest.MonkeyPatch,
    module: object,
    step: str,
    loop: Callable[..., Awaitable[None]],
    beat: Heartbeat,
    hangs: bool,
) -> None:
    seen: list[float | None] = []  # the beat at every turn
    third, never = asyncio.Event(), asyncio.Event()

    async def turn(*_: object) -> None:
        seen.append(beat.at)
        if len(seen) == 3:
            third.set()
            if hangs:
                await never.wait()
        beat.at = None  # only the loop itself can put it back
        raise RuntimeError("every turn fails")

    monkeypatch.setattr(module, step, turn)
    monkeypatch.setattr(jobs, "TICK_SECONDS", 0.01)
    monkeypatch.setattr(video_dispatch, "NEXT_ITEM", 0.001)
    task = asyncio.ensure_future(loop(bot, sessionmaker, config))
    try:
        await asyncio.wait_for(third.wait(), PATIENCE)
        last = beat.at
        await asyncio.sleep(0.2)
        assert None not in seen  # it had beaten before every turn
        assert (len(seen) == 3) is hangs
        if hangs:
            assert beat.at == last
    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)
