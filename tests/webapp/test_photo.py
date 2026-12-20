"""The player's Telegram photo for the profile (webapp/photo.py): the newest photo's size nearest
over 160 px, through the bot; anything else is a 204 and the page keeps the initial."""

import io
from typing import Any

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramNetworkError
from aiogram.methods import GetUserProfilePhotos
from aiogram.types import PhotoSize, UserProfilePhotos
from aiohttp.test_utils import TestClient

from shop_bot.services.identity import DISCORD_MIN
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


async def test_a_discord_player_is_not_asked_about(
    web: TestClient, telegram: dict[str, Any]
) -> None:
    r = await web.get("/api/photo", headers=auth(DISCORD_MIN + 5))
    assert r.status == 204
    assert "user" not in telegram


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


async def test_telegram_error_is_not_cached(web: TestClient, telegram: dict[str, Any]) -> None:
    telegram["photos"] = TelegramNetworkError(GetUserProfilePhotos(user_id=PLAYER), "down")
    first = await web.get("/api/photo", headers=auth())
    assert first.status == 204
    assert first.headers["Cache-Control"] == "no-store"
    telegram["photos"] = _photos(_size("s", 160))
    second = await web.get("/api/photo", headers=auth())
    assert second.status == 200 and await second.read() == JPEG
    assert telegram["calls"] == 2
