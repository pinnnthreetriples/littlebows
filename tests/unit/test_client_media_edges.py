"""The player's photo, the handlers called straight with a built request."""

import io
from collections import OrderedDict
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from aiohttp import web
from aiohttp.test_utils import make_mocked_request

from shop_bot.repos.uow import Uow
from shop_bot.services.identity import GUEST_MIN
from shop_bot.webapp import photo
from shop_bot.webapp.keys import BOT, PHOTO_CACHE, UOW, USER_ID

PLAYER = 1001
JPEG = b"\xff\xd8\xff\xe0 a photo"


class Telegram:
    """The bot's two calls the photo needs: a profile photo and the bytes of its file."""

    def __init__(self, data: bytes | None = JPEG) -> None:
        self.asked = 0
        self.data = data

    async def get_user_profile_photos(self, _user_id: int, limit: int | None = None):
        self.asked += 1
        return SimpleNamespace(photos=[[SimpleNamespace(file_id="s", width=160)]])

    async def download(self, _file_id: str) -> io.BytesIO | None:
        return None if self.data is None else io.BytesIO(self.data)


async def _photo(telegram: Telegram, cache: OrderedDict, user_id: int = PLAYER) -> web.Response:
    app = web.Application()
    app[BOT], app[PHOTO_CACHE] = telegram, cache  # type: ignore[assignment]  # fakes in place of the real bot
    request = make_mocked_request("GET", "/api/photo", app=app)
    request[USER_ID], request[UOW] = user_id, AsyncMock(spec=Uow)
    return await photo.get_photo(request)


async def test_a_site_guest_has_no_photo() -> None:
    telegram = Telegram()
    assert (await _photo(telegram, OrderedDict(), GUEST_MIN)).status == photo.NONE
    assert telegram.asked == 0


async def test_a_file_telegram_does_not_give_is_no_photo_and_is_not_asked_for_again() -> None:
    telegram, cache = Telegram(None), OrderedDict()
    assert (await _photo(telegram, cache)).status == photo.NONE
    assert (await _photo(telegram, cache)).status == photo.NONE
    assert telegram.asked == 1 and cache[PLAYER][1] is None


async def test_a_photo_kept_too_long_is_fetched_again(monkeypatch: pytest.MonkeyPatch) -> None:
    telegram, cache = Telegram(), OrderedDict()
    monkeypatch.setattr(photo, "CACHE_TTL", -1)
    first, second = await _photo(telegram, cache), await _photo(telegram, cache)
    assert (first.body, second.body) == (JPEG, JPEG) and telegram.asked == 2
