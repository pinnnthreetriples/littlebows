"""Custom emoji on the site: found through the shop bot, kept on disk (a TGS drawn into an
animated WebP), served by their kind to anyone, a year in the browser's cache."""

import asyncio
import gzip
import io
import json
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import GetCustomEmojiStickers, GetFile, TelegramMethod
from aiogram.types import File, Sticker
from aiohttp.test_utils import TestClient, TestServer
from PIL import Image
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
from tests.webchat.lottie import pulse, tgs
from tests.webchat.test_routes import BUYER

LOTTIE = pulse()
PICTURE, VIDEO, ANIMATED, GONE, BAD, BROKEN = "101", "202", "303", "404", "999", "505"
LASTING = "public, max-age=31536000, immutable"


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
        BROKEN: _sticker(BROKEN, is_animated=True),  # a TGS no animation can be drawn from
    }
    files = {
        f"file{PICTURE}": b"RIFF....WEBPVP8 ",
        f"file{VIDEO}": b"\x1aE\xdf\xa3 webm",
        f"file{ANIMATED}": tgs(LOTTIE),
        f"file{BROKEN}": tgs({"v": "5.5.2", "layers": []}),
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


def frames(data: bytes) -> list[int]:
    """An animated WebP's frame durations, in ms."""
    picture = Image.open(io.BytesIO(data))
    assert picture.format == "WEBP" and picture.size == (56, 56)
    durations = []
    for index in range(picture.n_frames):
        picture.seek(index)
        picture.load()
        durations.append(picture.info["duration"])
    return durations


def custom(emoji_id: str) -> str:
    return f"/w/emoji/custom/{emoji_id}"


async def test_each_kind_is_served_as_itself_and_kept(site, telegram) -> None:
    picture, video, animated = await asyncio.gather(
        *(site.get(custom(i)) for i in (PICTURE, VIDEO, ANIMATED))
    )
    assert picture.headers["Content-Type"] == "image/webp"
    assert await picture.read() == EmojiTelegram.files[f"file{PICTURE}"]
    assert picture.headers["Cache-Control"] == LASTING  # no session: the same for everyone
    assert video.headers["Content-Type"] == "video/webm"
    assert animated.headers["Content-Type"] == "image/webp"
    assert frames(await animated.read()) == [40] * 51  # the TGS drawn: 2 s at 25 frames a second
    assert [sorted(ids) for ids in telegram.asked()] == [[PICTURE, VIDEO, ANIMATED]]  # one call
    assert sorted(p.name for p in emoji.CACHE.iterdir()) == ["101.webp", "202.webm", "303.webp"]
    again = await site.get(custom(ANIMATED))
    assert again.status == 200 and again.headers["Cache-Control"] == LASTING
    assert len(telegram.asked()) == 1


async def test_the_same_emoji_asked_at_once_is_fetched_once(site, telegram) -> None:
    answers = await asyncio.gather(*(site.get(custom(ANIMATED)) for _ in range(3)))
    assert [a.status for a in answers] == [200, 200, 200]
    assert telegram.asked() == [[ANIMATED]]
    assert sum(isinstance(c, GetFile) for c in telegram.calls) == 1


@pytest.mark.parametrize("emoji_id", ["12ab", "1" * 21, "١٢٣"], ids=["letters", "long", "arabic"])
async def test_a_wrong_id_is_refused_without_asking(site, telegram, emoji_id) -> None:
    assert (await site.get(custom(emoji_id))).status == 404
    assert telegram.asked() == []


async def test_what_telegram_does_not_give_is_404_and_not_asked_again(site, telegram) -> None:
    for emoji_id in ("555", GONE, BROKEN):
        first = await site.get(custom(emoji_id))
        assert first.status == 404 and first.headers["Cache-Control"] == "no-store"
        assert (await site.get(custom(emoji_id))).status == 404
    assert telegram.asked() == [["555"], [GONE], [BROKEN]]
    assert not emoji.CACHE.exists() or not list(emoji.CACHE.iterdir())  # nothing half-made kept


async def test_one_bad_id_does_not_spoil_the_others(site, telegram) -> None:
    good, bad = await asyncio.gather(site.get(custom(PICTURE)), site.get(custom(BAD)))
    assert (good.status, bad.status) == (200, 404)
    together, *alone = telegram.asked()
    assert sorted(together) == [PICTURE, BAD] and sorted(alone) == [[PICTURE], [BAD]]


async def test_only_what_is_not_kept_counts_against_an_address(site, monkeypatch) -> None:
    monkeypatch.setattr(site.app[EMOJI_ASKS], "_per_address", 1)
    assert (await site.get(custom(PICTURE))).status == 200
    for _ in range(3):
        assert (await site.get(custom(PICTURE))).status == 200  # kept: free
    refused = await site.get(custom(VIDEO))
    assert refused.status == 429 and refused.headers["Cache-Control"] == "no-store"
    other = {"CF-Connecting-IP": "203.0.113.9"}  # another visitor behind Cloudflare
    assert (await site.get(custom(VIDEO), headers=other)).status == 200


async def test_a_lottie_kept_by_the_old_version_is_drawn_when_first_asked(site, telegram) -> None:
    emoji.CACHE.mkdir(parents=True)
    (emoji.CACHE / f"{ANIMATED}.json").write_text(json.dumps(LOTTIE))
    (emoji.CACHE / f"{BROKEN}.json").write_text('{"v": "5.5.2", "layers": []}')
    answers = await asyncio.gather(*(site.get(custom(ANIMATED)) for _ in range(2)))
    for answer in answers:
        assert answer.headers["Content-Type"] == "image/webp"
        assert len(frames(await answer.read())) == 51
    assert sorted(p.name for p in emoji.CACHE.iterdir()) == [f"{ANIMATED}.webp", f"{BROKEN}.json"]
    assert telegram.asked() == []
    assert (await site.get(custom(BROKEN))).status == 404  # not drawable: Telegram's file then
    assert telegram.asked() == [[BROKEN]]
    assert sorted(p.name for p in emoji.CACHE.iterdir()) == [f"{ANIMATED}.webp"]


async def test_the_least_recently_used_files_go_first(site, monkeypatch) -> None:
    monkeypatch.setattr(emoji, "CACHE_KEEP", 2)
    for emoji_id in (PICTURE, VIDEO):
        assert (await site.get(custom(emoji_id))).status == 200
    os.utime(emoji.CACHE / f"{VIDEO}.webm", (1, 1))  # the video was asked long ago
    assert (await site.get(custom(PICTURE))).status == 200  # kept, and now the latest
    assert (await site.get(custom(ANIMATED))).status == 200
    assert sorted(p.name for p in emoji.CACHE.iterdir()) == [f"{PICTURE}.webp", f"{ANIMATED}.webp"]


def test_a_tgs_unzips_only_to_lottie_of_a_sane_size(monkeypatch: pytest.MonkeyPatch) -> None:
    assert json.loads(emoji.lottie(gzip.compress(b'{"v": 1}'))) == {"v": 1}
    for broken in (b"not gzip", gzip.compress(b"[1]"), gzip.compress(b"{}")[:-4]):
        with pytest.raises(Missing):
            emoji.lottie(broken)
    monkeypatch.setattr(emoji, "MAX_LOTTIE", 1000)
    with pytest.raises(Missing):
        emoji.lottie(gzip.compress(b"{" + b" " * 5000 + b"}"))  # a zip bomb in small
