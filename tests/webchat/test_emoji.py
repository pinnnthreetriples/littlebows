"""Custom emoji on the site: found through the shop bot, kept on disk, served by their kind."""

import asyncio
import gzip
import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import GetCustomEmojiStickers, GetFile, TelegramMethod
from aiogram.types import File, Sticker
from aiohttp.test_utils import TestClient, TestServer
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.fsm_storage import DbStorage
from shop_bot.db.models.shop import User
from shop_bot.main import build_dispatcher
from shop_bot.webapp.server import build_app
from shop_bot.webchat import emoji, setup
from shop_bot.webchat.files import Missing
from shop_bot.webchat.keys import EMOJI_ASKS
from tests.handlers.harness import TEST_TOKEN, RecordingSession
from tests.webchat.test_routes import BUYER, _signed_in

LOTTIE = {"v": "5.5.2", "fr": 60, "layers": []}
PICTURE, VIDEO, ANIMATED, GONE, BAD = "101", "202", "303", "404", "999"


def _sticker(emoji_id: str, **kind: bool) -> Sticker:
    return Sticker(
        file_id=f"file{emoji_id}",
        file_unique_id=f"u{emoji_id}",
        type="custom_emoji",
        width=100,
        height=100,
        is_animated=kind.get("is_animated", False),
        is_video=kind.get("is_video", False),
        custom_emoji_id=emoji_id,
    )


class EmojiTelegram(RecordingSession):
    """Telegram that knows three custom emoji; a call naming BAD is refused whole."""

    stickers = {
        PICTURE: _sticker(PICTURE),
        VIDEO: _sticker(VIDEO, is_video=True),
        ANIMATED: _sticker(ANIMATED, is_animated=True),
        GONE: _sticker(GONE),  # known, but its file cannot be downloaded
    }
    files = {
        f"file{PICTURE}": b"RIFF....WEBPVP8 ",
        f"file{VIDEO}": b"\x1aE\xdf\xa3 webm",
        f"file{ANIMATED}": gzip.compress(json.dumps(LOTTIE).encode()),
    }

    async def make_request(self, bot: Bot, method: TelegramMethod[Any], timeout: int | None = None):
        if isinstance(method, GetCustomEmojiStickers):
            self.calls.append(method)
            if BAD in method.custom_emoji_ids and len(method.custom_emoji_ids) > 1:
                raise TelegramBadRequest(method, "Bad Request: invalid custom emoji identifier")
            return [self.stickers[i] for i in method.custom_emoji_ids if i in self.stickers]
        if isinstance(method, GetFile):
            self.calls.append(method)
            if method.file_id not in self.files:
                raise TelegramBadRequest(method, "Bad Request: file is too big")
            return File(file_id=method.file_id, file_unique_id="u", file_path=method.file_id)
        return await super().make_request(bot, method, timeout)

    async def stream_content(self, *args: Any, **kwargs: Any):
        yield self.files[kwargs["url"].rsplit("/", 1)[-1]]

    def asked(self) -> list[list[str]]:
        return [c.custom_emoji_ids for c in self.calls if isinstance(c, GetCustomEmojiStickers)]


@pytest.fixture
def telegram() -> EmojiTelegram:
    return EmojiTelegram()


@asynccontextmanager
async def served(
    sessionmaker: async_sessionmaker, tmp_path, monkeypatch: pytest.MonkeyPatch, telegram
) -> AsyncIterator[TestClient]:
    """The site, its shop bot talking to `telegram`, a buyer in the database."""
    monkeypatch.setattr(setup, "STORE_URL", f"sqlite+aiosqlite:///{tmp_path / 'web.db'}")
    monkeypatch.setattr(emoji, "CACHE", tmp_path / "web_emoji")
    monkeypatch.setattr(emoji, "GATHER_SECONDS", 0.3)  # requests at once share a call
    config = Settings(bot_token=TEST_TOKEN, admin_ids=frozenset({1}))
    async with sessionmaker() as session:
        session.add(User(id=BUYER, first_name="Вера", username="vera", lang="ru"))
        await session.commit()
    storage = DbStorage(f"sqlite+aiosqlite:///{tmp_path / 'fsm.db'}")
    dp = build_dispatcher(config, sessionmaker, storage=storage)
    app = build_app(config, sessionmaker, Bot(TEST_TOKEN, session=telegram), None, dp)
    async with TestClient(TestServer(app)) as client:
        yield client
    await storage.close()


@pytest.fixture
async def site(
    sessionmaker: async_sessionmaker, tmp_path, monkeypatch: pytest.MonkeyPatch, telegram
) -> AsyncIterator[TestClient]:
    async with served(sessionmaker, tmp_path, monkeypatch, telegram) as client:
        yield client


@pytest.fixture
async def headers(site: TestClient, sessionmaker: async_sessionmaker) -> dict[str, str]:
    return await _signed_in(site, sessionmaker)


async def test_each_kind_is_served_as_itself_and_kept(site, headers, telegram) -> None:
    picture, video, animated = await asyncio.gather(
        *(site.get(f"/w/api/emoji/{i}", headers=headers) for i in (PICTURE, VIDEO, ANIMATED))
    )
    assert picture.headers["Content-Type"] == "image/webp"
    assert await picture.read() == EmojiTelegram.files[f"file{PICTURE}"]
    assert picture.headers["Cache-Control"] == "private, max-age=31536000, immutable"
    assert video.headers["Content-Type"] == "video/webm"
    assert animated.headers["Content-Type"] == "application/json"
    assert await animated.json() == LOTTIE  # the TGS unzipped
    assert [sorted(ids) for ids in telegram.asked()] == [[PICTURE, VIDEO, ANIMATED]]  # one call
    again = await site.get(f"/w/api/emoji/{ANIMATED}", headers=headers)
    assert again.status == 200 and len(telegram.asked()) == 1


async def test_the_same_emoji_asked_at_once_is_fetched_once(site, headers, telegram) -> None:
    answers = await asyncio.gather(
        *(site.get(f"/w/api/emoji/{PICTURE}", headers=headers) for _ in range(3))
    )
    assert [a.status for a in answers] == [200, 200, 200]
    assert telegram.asked() == [[PICTURE]]
    assert sum(isinstance(c, GetFile) for c in telegram.calls) == 1


@pytest.mark.parametrize("emoji_id", ["12ab", "1" * 21, "١٢٣"], ids=["letters", "long", "arabic"])
async def test_a_wrong_id_is_refused_without_asking(site, headers, telegram, emoji_id) -> None:
    assert (await site.get(f"/w/api/emoji/{emoji_id}", headers=headers)).status == 404
    assert telegram.asked() == []


async def test_only_a_signed_in_page_may_ask(site, telegram) -> None:
    assert (await site.get(f"/w/api/emoji/{PICTURE}")).status == 401
    assert telegram.asked() == []


async def test_what_telegram_does_not_give_is_404_and_not_asked_again(
    site, headers, telegram
) -> None:
    for emoji_id in ("555", GONE):
        first = await site.get(f"/w/api/emoji/{emoji_id}", headers=headers)
        assert first.status == 404 and first.headers["Cache-Control"] == "no-store"
        assert (await site.get(f"/w/api/emoji/{emoji_id}", headers=headers)).status == 404
    assert telegram.asked() == [["555"], [GONE]]


async def test_one_bad_id_does_not_spoil_the_others(site, headers, telegram) -> None:
    good, bad = await asyncio.gather(
        site.get(f"/w/api/emoji/{PICTURE}", headers=headers),
        site.get(f"/w/api/emoji/{BAD}", headers=headers),
    )
    assert (good.status, bad.status) == (200, 404)
    together, *alone = telegram.asked()
    assert sorted(together) == [PICTURE, BAD] and sorted(alone) == [[PICTURE], [BAD]]


async def test_asking_for_new_emoji_is_limited(site, headers, monkeypatch) -> None:
    monkeypatch.setattr(site.app[EMOJI_ASKS], "_per_address", 1)
    assert (await site.get(f"/w/api/emoji/{PICTURE}", headers=headers)).status == 200
    assert (await site.get(f"/w/api/emoji/{VIDEO}", headers=headers)).status == 429
    assert (await site.get(f"/w/api/emoji/{PICTURE}", headers=headers)).status == 200  # kept


def test_a_tgs_unzips_only_to_lottie_of_a_sane_size(monkeypatch: pytest.MonkeyPatch) -> None:
    assert json.loads(emoji.lottie(gzip.compress(b'{"v": 1}'))) == {"v": 1}
    for broken in (b"not gzip", gzip.compress(b"[1]"), gzip.compress(b"{}")[:-4]):
        with pytest.raises(Missing):
            emoji.lottie(broken)
    monkeypatch.setattr(emoji, "MAX_LOTTIE", 1000)
    with pytest.raises(Missing):
        emoji.lottie(gzip.compress(b"{" + b" " * 5000 + b"}"))  # a zip bomb in small
