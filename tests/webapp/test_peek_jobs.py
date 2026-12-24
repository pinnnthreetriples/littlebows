"""The preview editor's slow work: beside the requests, with no database connection held."""

import asyncio
import os
import time
from pathlib import Path
from unittest.mock import AsyncMock

import pytest
from aiogram import Bot
from aiohttp.test_utils import TestClient, TestServer
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.services import peek_cache, peek_cut, peek_jobs, peek_queue
from shop_bot.webapp.server import build_app
from tests.webapp.conftest import ADMIN, PLAYER, auth
from tests.webapp.test_admin_peeks import settled


@pytest.fixture
def config(config: Settings, tmp_path: Path) -> Settings:
    config.peeks_dir = tmp_path / "peeks"
    return config


@pytest.fixture
def fetched(monkeypatch: pytest.MonkeyPatch) -> dict[str, list[str]]:
    """Telegram that sends a video only when `gate` is opened; what was asked, sent and dropped."""
    told: dict[str, list[str]] = {"asked": [], "sent": [], "dropped": []}
    gate = asyncio.Event()

    async def download(_bot: Bot, file_id: str, dest: Path) -> None:
        told["asked"].append(file_id)
        try:
            await gate.wait()
        except asyncio.CancelledError:
            told["dropped"].append(file_id)
            raise
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(b"video")
        told["sent"].append(file_id)

    async def source(_bot, _config, link: VideoLink, _row) -> peek_queue.Source:
        return peek_queue.Source(link.file_id or "", 10)

    monkeypatch.setattr(peek_cache, "_download_to", download)
    monkeypatch.setattr(peek_queue, "resolve_source", source)
    monkeypatch.setattr(peek_cut, "length", AsyncMock(return_value=10.0))
    monkeypatch.setattr(peek_cut, "filmstrip", AsyncMock(return_value=b"strip"))
    monkeypatch.setattr(peek_cut, "cut", AsyncMock(return_value=b"piece"))
    monkeypatch.setattr(peek_jobs, "gate", gate, raising=False)
    return told


def let_go() -> None:
    peek_jobs.gate.set()  # type: ignore[attr-defined]


async def links(maker: async_sessionmaker, n: int) -> list[int]:
    async with maker() as session:
        made = [
            VideoLink(url=f"https://t.me/c/1/{i}", file_id=f"f{i}", active=True) for i in range(n)
        ]
        session.add_all(made)
        await session.commit()
        return [link.id for link in made]


async def test_leafing_through_twenty_videos_fetches_the_last_and_holds_no_player_up(
    web: TestClient, sessionmaker: async_sessionmaker, fetched: dict[str, list[str]]
) -> None:
    ids = await links(sessionmaker, 20)
    for link_id in ids:  # the shop's database has 15 connections for everybody
        r = await web.get(f"/api/admin/peeks/{link_id}", headers=auth(ADMIN))
        assert (await r.json())["preparing"] is True
        await asyncio.sleep(0.02)
    pool = sessionmaker.kw["bind"].sync_engine.pool
    assert pool.checkedout() == 0
    assert (await web.get("/api/state", headers=auth(PLAYER))).status == 200
    let_go()
    assert (await settled(web, ids[-1]))["duration"] == 10.0
    assert fetched["sent"] == ["f19"]
    assert set(fetched["dropped"]) == set(fetched["asked"]) - {"f19"}


async def test_a_cut_goes_on_when_the_owner_looks_at_another_video(
    web: TestClient, sessionmaker: async_sessionmaker, fetched: dict[str, list[str]]
) -> None:
    first, second = await links(sessionmaker, 2)
    path = f"/api/admin/peeks/{first}/action"
    assert (await web.post(path, json={"action": "auto"}, headers=auth(ADMIN))).status == 200
    for action in ("auto", "off"):  # one at a time, and not hidden under the knife
        r = await web.post(path, json={"action": action}, headers=auth(ADMIN))
        assert r.status == 400 and "нарезается" in (await r.json())["message"]
    await web.get(f"/api/admin/peeks/{second}", headers=auth(ADMIN))
    let_go()
    assert (await settled(web, first))["state"] == "ready"
    async with sessionmaker() as session:
        row = await Uow(session).peeks.get(first)
        assert row is not None and (row.manual, row.file_id) == (False, "f0")


async def test_a_video_that_left_the_archive_gets_no_piece(
    web: TestClient, sessionmaker: async_sessionmaker, fetched: dict[str, list[str]], config
) -> None:
    (link_id,) = await links(sessionmaker, 1)
    await web.get(f"/api/admin/peeks/{link_id}", headers=auth(ADMIN))
    path = f"/api/admin/peeks/{link_id}/action"
    await web.post(path, json={"action": "auto"}, headers=auth(ADMIN))
    async with sessionmaker() as session:
        link = await session.get(VideoLink, link_id)
        assert link is not None
        link.active = False
        await session.commit()
    let_go()
    await asyncio.sleep(0.1)
    assert not list(config.peeks_dir.glob("*.webp"))
    async with sessionmaker() as session:
        assert await session.get(VideoPeek, link_id) is None


async def test_an_unexpected_failure_is_told(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    fetched: dict[str, list[str]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    (link_id,) = await links(sessionmaker, 1)
    monkeypatch.setattr(peek_cache, "prepare_video", AsyncMock(side_effect=RuntimeError("bug")))
    assert (await settled(web, link_id))["error"] == "Не удалось подготовить видео."


async def test_the_bots_copy_of_the_file_is_kept_for_the_next_cut(
    web: TestClient, sessionmaker: async_sessionmaker, fetched: dict[str, list[str]]
) -> None:
    (link_id,) = await links(sessionmaker, 1)
    async with sessionmaker() as session:
        session.add(VideoPeek(link_id=link_id, state="none"))
        await session.commit()
    let_go()
    await settled(web, link_id)
    async with sessionmaker() as session:
        row = await session.get(VideoPeek, link_id)
        assert row is not None and (row.state, row.file_id, row.size) == ("none", "f0", 10)


async def test_the_sources_leave_the_disk(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot, monkeypatch: pytest.MonkeyPatch
) -> None:
    """At the start (a crash left them), in time without a new look, and at the stop."""
    monkeypatch.setattr(peek_jobs, "SWEEP", 0.01)
    root = peek_cache.cache_root(config.peeks_dir)
    root.mkdir(parents=True)
    (root / "1.mp4.part").write_bytes(b"half")
    async with TestClient(TestServer(build_app(config, sessionmaker, bot))):
        assert not root.exists()
        root.mkdir()
        for name, age in (("2.mp4", 0), ("3.mp4", peek_cache.CACHE_TTL + 60)):
            (root / name).write_bytes(b"video")
            os.utime(root / name, (time.time() - age,) * 2)
        await asyncio.sleep(0.2)
        assert [p.name for p in root.iterdir()] == ["2.mp4"]
    assert not root.exists()
