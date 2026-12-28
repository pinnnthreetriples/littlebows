"""Concurrency and cancellation regression tests for video deletion."""

import asyncio
from pathlib import Path
from unittest.mock import AsyncMock

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.services import peek_cache, video_delete
from shop_bot.services.channel_deleter import ChannelDeleter
from shop_bot.services.games.peek import file_of
from shop_bot.webapp.keys import BOT, CHANNEL_DELETER, PEEK_JOBS
from tests.handlers.harness import TEST_TOKEN
from tests.journal_rows import journal
from tests.webapp.conftest import ADMIN, auth
from tests.webapp.test_admin_peeks_delete import _seed


@pytest.fixture(autouse=True)
def no_network_warm(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ChannelDeleter, "warm", AsyncMock())


@pytest.fixture
def config(tmp_path: Path) -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        webapp_url="https://games.test",
        admin_ids=frozenset({ADMIN}),
        peeks_dir=tmp_path / "peeks",
        tg_api_id=12345,
        tg_api_hash="hash",
        tg_user_session="session",
    )


@pytest.fixture
def peeks_dir(config: Settings) -> Path:
    return config.peeks_dir


async def test_concurrent_ops_blocked_and_phase2_cancel_restores(
    web: TestClient, sessionmaker: async_sessionmaker, peeks_dir: Path, config: Settings
) -> None:
    data = await _seed(sessionmaker, peeks_dir)
    lid = data["reg"]
    entered = asyncio.Event()
    proceed = asyncio.Event()

    async def slow_delete(_posts):
        entered.set()
        await proceed.wait()
        return 1

    web.app[CHANNEL_DELETER].delete_posts = AsyncMock(side_effect=slow_delete)
    async with sessionmaker() as session:
        first = asyncio.create_task(
            video_delete.delete_video(
                Uow(session),
                sessionmaker,
                config,
                web.app[PEEK_JOBS],
                web.app[CHANNEL_DELETER],
                ADMIN,
                lid,
            )
        )
        await entered.wait()
        r_dup = await web.delete(f"/api/admin/peeks/{lid}", headers=auth(ADMIN))
        assert r_dup.status == 400 and "уже удаляется" in (await r_dup.json())["message"]
        assert (await web.get(f"/api/admin/peeks/{lid}", headers=auth(ADMIN))).status == 400
        cut_body = {"clips": [{"start": 0, "end": 1}]}
        assert (
            await web.post(f"/api/admin/peeks/{lid}/cut", json=cut_body, headers=auth(ADMIN))
        ).status == 400
        assert (
            await web.post(
                f"/api/admin/peeks/{lid}/action", json={"action": "off"}, headers=auth(ADMIN)
            )
        ).status == 400
        first.cancel()
        with pytest.raises(asyncio.CancelledError):
            await first

    async with sessionmaker() as session:
        link = await session.get(VideoLink, lid)
        assert link is not None and link.active is True
    assert not web.app[PEEK_JOBS].deleting(lid)


async def test_phase3_cancel_still_finalizes_and_drop_cached_respects_lock(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    peeks_dir: Path,
    config: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    data = await _seed(sessionmaker, peeks_dir)
    lid = data["reg"]
    async with peek_cache._lock(lid):
        assert peek_cache.drop_cached(peeks_dir, lid) is False
        assert data["mp4"].exists()

    entered = asyncio.Event()
    release = asyncio.Event()
    orig_finalize = video_delete._finalize

    async def slow_finalize(*args):
        entered.set()
        await release.wait()
        return await orig_finalize(*args)

    monkeypatch.setattr(video_delete, "_finalize", slow_finalize)
    web.app[CHANNEL_DELETER].delete_posts = AsyncMock(return_value=1)
    async with sessionmaker() as session:
        task = asyncio.create_task(
            video_delete.delete_video(
                Uow(session),
                sessionmaker,
                config,
                web.app[PEEK_JOBS],
                web.app[CHANNEL_DELETER],
                ADMIN,
                lid,
            )
        )
        await entered.wait()
        task.cancel()
        await asyncio.sleep(0)
        release.set()
        with pytest.raises(asyncio.CancelledError):
            await task

    assert not file_of(peeks_dir, data["tok"]).exists()
    assert not data["mp4"].exists()
    async with sessionmaker() as session:
        link = await session.get(VideoLink, lid)
        assert link is not None and link.active is False
        assert await session.get(VideoPeek, lid) is None
    assert len(await journal(sessionmaker)) == 1


async def test_cancel_during_stop_prepare_restores_and_peek_queue_skips_inactive(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    peeks_dir: Path,
    config: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from shop_bot.services import peek_queue

    data = await _seed(sessionmaker, peeks_dir)
    lid = data["reg"]
    entered = asyncio.Event()

    async def slow_stop(_lid: int) -> None:
        entered.set()
        await asyncio.sleep(5)

    monkeypatch.setattr(web.app[PEEK_JOBS], "stop_prepare", slow_stop)
    web.app[CHANNEL_DELETER].delete_posts = AsyncMock(return_value=1)
    async with sessionmaker() as session:
        task = asyncio.create_task(
            video_delete.delete_video(
                Uow(session),
                sessionmaker,
                config,
                web.app[PEEK_JOBS],
                web.app[CHANNEL_DELETER],
                ADMIN,
                lid,
            )
        )
        await entered.wait()
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
    web.app[CHANNEL_DELETER].delete_posts.assert_not_awaited()
    async with sessionmaker() as session:
        link = await session.get(VideoLink, lid)
        assert link is not None and link.active is True

    # peek_queue.step() must skip a link deactivated after next_link() returned it
    async with sessionmaker() as session:
        stale = await session.get(VideoLink, data["other"])
        link_row = await session.get(VideoLink, data["other"])
        link_row.active = False
        await session.commit()
    from shop_bot.repos.video_peek import VideoPeekRepo

    monkeypatch.setattr(VideoPeekRepo, "next_link", AsyncMock(return_value=stale))
    assert await peek_queue.step(web.app[BOT], sessionmaker, config) is True
    async with sessionmaker() as session:
        assert await session.get(VideoPeek, data["other"]) is None
