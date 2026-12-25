"""The player's Telegram photo for the profile (webapp/photo.py): the newest photo's size nearest
over 160 px, through the bot; anything else is a 204 and the page keeps the initial."""

import asyncio
import io
from collections.abc import Awaitable, Callable
from types import SimpleNamespace
from typing import Any, cast

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramNetworkError
from aiogram.methods import GetUserProfilePhotos
from aiogram.types import PhotoSize, UserProfilePhotos
from aiohttp import ClientPayloadError
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import AsyncEngine
from sqlalchemy.pool import AsyncAdaptedQueuePool

from shop_bot.services import day_visits
from shop_bot.webapp import photo
from tests.webapp.conftest import PLAYER, auth

JPEG = b"\xff\xd8\xff\xe0 a photo"


def _size(file_id: str, side: int) -> PhotoSize:
    return PhotoSize(file_id=file_id, file_unique_id=file_id, width=side, height=side)


def _photos(*sizes: PhotoSize) -> UserProfilePhotos:
    return UserProfilePhotos(total_count=1 if sizes else 0, photos=[list(sizes)] if sizes else [])


@pytest.fixture
def telegram(monkeypatch: pytest.MonkeyPatch, bot: Bot) -> dict[str, Any]:
    """What Telegram answers: the photos and the bytes of a file; what was asked is kept."""
    seen: dict[str, Any] = {
        "calls": 0,
        "photos": _photos(_size("s", 160), _size("m", 320), _size("b", 640)),
    }

    async def photos(user_id: int, limit: int | None = None, **_: Any) -> UserProfilePhotos:
        seen["calls"] += 1
        seen["user"], seen["limit"] = user_id, limit
        if isinstance(seen["photos"], Exception):
            raise seen["photos"]
        return seen["photos"]

    async def download(file_id: str, *_: Any, **__: Any) -> io.BytesIO:
        seen["file"] = file_id
        return io.BytesIO(JPEG)

    monkeypatch.setattr(bot, "get_user_profile_photos", photos)
    monkeypatch.setattr(bot, "download", download)
    return seen


async def test_the_newest_photo_comes_through_the_bot(
    web: TestClient, telegram: dict[str, Any]
) -> None:
    r = await web.get("/api/photo", headers=auth())
    assert r.status == 200
    assert r.content_type == "image/jpeg"
    assert await r.read() == JPEG
    assert (telegram["user"], telegram["limit"], telegram["file"]) == (PLAYER, 1, "s")


async def test_small_photos_give_the_biggest_there_is(
    web: TestClient, telegram: dict[str, Any]
) -> None:
    telegram["photos"] = _photos(_size("a", 80), _size("b", 120))
    r = await web.get("/api/photo", headers=auth())
    assert r.status == 200
    assert telegram["file"] == "b"


async def test_no_photo_is_no_content(web: TestClient, telegram: dict[str, Any]) -> None:
    telegram["photos"] = _photos()
    r = await web.get("/api/photo", headers=auth())
    assert r.status == 204


async def test_telegram_failing_is_no_content(web: TestClient, telegram: dict[str, Any]) -> None:
    telegram["photos"] = TelegramNetworkError(GetUserProfilePhotos(user_id=PLAYER), "down")
    r = await web.get("/api/photo", headers=auth())
    assert r.status == 204


async def test_no_sign_in_no_photo(web: TestClient, telegram: dict[str, Any]) -> None:
    r = await web.get("/api/photo")
    assert r.status == 401
    assert "user" not in telegram


async def test_photo_is_cached_with_private_max_age(
    web: TestClient, telegram: dict[str, Any]
) -> None:
    first = await web.get("/api/photo", headers=auth())
    second = await web.get("/api/photo", headers=auth())
    assert first.status == second.status == 200
    assert first.headers["Cache-Control"] == "private, max-age=3600"
    assert second.headers["Cache-Control"] == "private, max-age=3600"
    assert await first.read() == await second.read() == JPEG
    assert telegram["calls"] == 1


async def test_a_failure_is_remembered_for_a_short_while_only(
    web: TestClient, telegram: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Not asked again at every opening of the game while Telegram is down, but a passing failure
    must not hide the photo for as long as «there is no photo» is kept."""
    now = 1000.0
    monkeypatch.setattr(photo, "time", SimpleNamespace(monotonic=lambda: now))
    telegram["photos"] = TelegramNetworkError(GetUserProfilePhotos(user_id=PLAYER), "down")
    first = await web.get("/api/photo", headers=auth())
    assert first.status == 204
    assert first.headers["Cache-Control"] == "no-store"
    telegram["photos"] = _photos(_size("s", 160))
    now += photo.FAILED_TTL - 1
    again = await web.get("/api/photo", headers=auth())
    assert again.status == 204
    assert again.headers["Cache-Control"] == "no-store"
    assert telegram["calls"] == 1
    now += 1
    later = await web.get("/api/photo", headers=auth())
    assert later.status == 200 and await later.read() == JPEG
    assert telegram["calls"] == 2


async def test_a_file_that_does_not_load_is_a_failure_too(
    web: TestClient, telegram: dict[str, Any], bot: Bot, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def broken(*_: Any, **__: Any) -> None:
        raise ClientPayloadError("cut off")  # not an OSError

    monkeypatch.setattr(bot, "download", broken)
    for _ in range(2):
        assert (await web.get("/api/photo", headers=auth())).status == 204
    assert telegram["calls"] == 1


@pytest.fixture
def slow(monkeypatch: pytest.MonkeyPatch, bot: Bot) -> Callable[[int], Awaitable[None]]:
    """Telegram never answers about photos; the result waits until that many requests ask it."""
    asked = asyncio.Semaphore(0)

    async def never(*_: Any, **__: Any) -> None:
        asked.release()
        await asyncio.Event().wait()

    async def reached(count: int) -> None:
        async with asyncio.timeout(5):  # less than the wait for a connection
            for _ in range(count):
                await asked.acquire()

    monkeypatch.setattr(bot, "get_user_profile_photos", never)
    return reached


async def test_telegram_too_slow_is_no_content(
    web: TestClient, slow: Callable[[int], Awaitable[None]], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(photo, "ASK_SECONDS", 0.05)
    async with asyncio.timeout(5):
        r = await web.get("/api/photo", headers=auth())
    assert r.status == 204


async def test_slow_photos_hold_no_connection_and_delay_no_other_request(
    web: TestClient,
    engine: AsyncEngine,
    slow: Callable[[int], Awaitable[None]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(photo, "ASK_SECONDS", 60)
    pool = cast(AsyncAdaptedQueuePool, engine.pool)
    # A known player: a newcomer's record is committed first, which gives the connection back.
    assert (await web.get("/api/state", headers=auth())).status == 200
    await day_visits.drain()  # their visit is written beside the answer, on a connection of its own
    crowd = [asyncio.create_task(web.get("/api/photo", headers=auth()))]
    try:
        await slow(1)
        assert pool.checkedout() == 0
        # more than the pool has connections (5 + 10)
        crowd += [asyncio.create_task(web.get("/api/photo", headers=auth())) for _ in range(20)]
        await slow(20)
        assert pool.checkedout() == 0
        async with asyncio.timeout(5):
            r = await web.get("/api/state", headers=auth())
        assert r.status == 200
    finally:
        for task in crowd:
            task.cancel()
        await asyncio.gather(*crowd, return_exceptions=True)
