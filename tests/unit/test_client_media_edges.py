"""The player's photo and the sample files, the handlers called straight with a built request."""

import io
from collections import OrderedDict
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock

import pytest
from aiohttp import web
from aiohttp.test_utils import make_mocked_request
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services.identity import GUEST_MIN
from shop_bot.webapp import photo, samples_api, signed
from shop_bot.webapp.keys import BOT, CONFIG, MAKER, PHOTO_CACHE, UOW, USER_ID
from tests.handlers.harness import TEST_TOKEN
from tests.webapp.samples_helpers import add_sample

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


def _config(tmp_path: Path) -> Settings:
    return Settings(bot_token=TEST_TOKEN, samples_dir=tmp_path / "samples")


async def _media(
    maker: async_sessionmaker, config: Settings, sample_id: int, name: str
) -> web.StreamResponse:
    app = web.Application()
    app[CONFIG], app[MAKER] = config, maker
    address = signed.sign(samples_api.PURPOSE, TEST_TOKEN, PLAYER, 600)
    info: dict[str, Any] = {"signed": address, "sample_id": str(sample_id), "name": name}
    request = make_mocked_request("GET", "/media", app=app, match_info=info)
    return await samples_api.media(request)


async def _player(maker: async_sessionmaker) -> None:
    async with maker() as session:
        uow = Uow(session)
        await uow.users.touch(PLAYER, None, "Игрок", None)
        await uow.commit()


async def test_a_player_gets_the_file_of_a_visible_sample(
    sessionmaker: async_sessionmaker, tmp_path: Path
) -> None:
    config = _config(tmp_path)
    await _player(sessionmaker)
    sample_id = await add_sample(sessionmaker, config.samples_dir, "clip")
    answer = await _media(sessionmaker, config, sample_id, "v-clip.mp4")
    assert isinstance(answer, web.FileResponse)


async def test_an_unknown_hidden_or_lost_sample_gives_not_found(
    sessionmaker: async_sessionmaker, tmp_path: Path
) -> None:
    config = _config(tmp_path)
    await _player(sessionmaker)
    draft = await add_sample(sessionmaker, config.samples_dir, "draft", visible=False)
    lost = await add_sample(sessionmaker, config.samples_dir, "lost")
    (config.samples_dir / "v-lost.mp4").unlink()
    for sample_id, name in ((999, "v-x.mp4"), (draft, "v-draft.mp4"), (lost, "v-lost.mp4")):
        with pytest.raises(web.HTTPNotFound):
            await _media(sessionmaker, config, sample_id, name)
