"""Ordinary emoji animated on the site: Telegram's set AnimatedEmojies, read through the shop bot,
its stickers kept on disk like the custom emoji."""

import asyncio
import gzip
import json
from collections.abc import AsyncIterator
from typing import Any

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest, TelegramRetryAfter
from aiogram.methods import GetFile, GetStickerSet, TelegramMethod
from aiogram.types import Sticker, StickerSet
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.webchat import animated
from shop_bot.webchat.keys import EMOJI_ASKS
from tests.webchat.test_emoji import EmojiTelegram, served
from tests.webchat.test_routes import _signed_in

HEART, THUMB, GONE = "❤️", "👍", "🙈"
LOTTIE = {"v": "5.5.2", "fr": 60, "w": 512, "h": 512, "layers": []}


def _sticker(emoji: str, file_id: str) -> Sticker:
    return Sticker(
        file_id=file_id,
        file_unique_id=f"u{file_id}",
        type="regular",
        width=512,
        height=512,
        is_animated=True,
        is_video=False,
        emoji=emoji,
    )


class SetTelegram(EmojiTelegram):
    """Telegram with the set: ❤ written without U+FE0F, 👍 twice, 🙈 whose file is gone."""

    refuse: Exception | None = None
    files = EmojiTelegram.files | {
        "heart": gzip.compress(json.dumps(LOTTIE).encode()),
        "thumb": gzip.compress(json.dumps(LOTTIE | {"nm": "first"}).encode()),
    }

    async def make_request(self, bot: Bot, method: TelegramMethod[Any], timeout: int | None = None):
        if isinstance(method, GetStickerSet):
            self.calls.append(method)
            if self.refuse:
                raise self.refuse
            stickers = [
                _sticker("❤", "heart"),
                _sticker(THUMB, "thumb"),
                _sticker(THUMB, "thumb-again"),
                _sticker(GONE, "gone"),
            ]
            return StickerSet(
                name=method.name, title="Animated Emoji", sticker_type="regular", stickers=stickers
            )
        return await super().make_request(bot, method, timeout)

    def sets(self) -> list[str]:
        return [c.name for c in self.calls if isinstance(c, GetStickerSet)]

    def downloads(self) -> int:
        return sum(isinstance(c, GetFile) for c in self.calls)


@pytest.fixture
def telegram() -> SetTelegram:
    return SetTelegram()


@pytest.fixture
async def site(
    sessionmaker: async_sessionmaker, tmp_path, monkeypatch: pytest.MonkeyPatch, telegram
) -> AsyncIterator[TestClient]:
    async with served(sessionmaker, tmp_path, monkeypatch, telegram) as client:
        yield client


@pytest.fixture
async def headers(site: TestClient, sessionmaker: async_sessionmaker) -> dict[str, str]:
    return await _signed_in(site, sessionmaker)


def key(emoji: str) -> str:
    return animated.key_of(emoji)


def test_a_key_is_the_code_points_without_the_emoji_selector() -> None:
    assert key("❤️") == key("❤") == "2764"
    assert key("👨‍💻") == "1f468-200d-1f4bb"
    assert key("1️⃣") == "31-20e3"
    assert key("👍🏽") == "1f44d-1f3fd"  # a skin tone is another emoji, not the yellow one
    assert all(map(animated.valid, ("2764", "1f468-200d-1f4bb", "31-20e3")))
    for wrong in ("", "2764-", "../2764", "2764.json", "1F44D", "1" * 7, "-".join(["2a"] * 11)):
        assert not animated.valid(wrong)


async def test_the_page_learns_which_emoji_move_from_one_reading_of_the_set(
    site, headers, telegram
) -> None:
    answers = await asyncio.gather(*(site.get("/w/api/anim", headers=headers) for _ in range(3)))
    for answer in answers:
        assert answer.status == 200 and answer.headers["Cache-Control"] == "no-store"
        assert (await answer.json())["keys"] == sorted([key(HEART), key(THUMB), key(GONE)])
    assert telegram.sets() == ["AnimatedEmojies"]


async def test_an_animation_is_served_unzipped_and_kept(site, headers, telegram) -> None:
    first, again = await asyncio.gather(
        *(site.get(f"/w/api/anim/{key(THUMB)}", headers=headers) for _ in range(2))
    )
    assert first.headers["Content-Type"] == "application/json"
    assert first.headers["Cache-Control"] == "private, max-age=31536000, immutable"
    assert await first.json() == await again.json() == LOTTIE | {"nm": "first"}  # the first 👍
    heart = await site.get(f"/w/api/anim/{key(HEART)}", headers=headers)
    assert await heart.json() == LOTTIE
    assert (await site.get(f"/w/api/anim/{key(THUMB)}", headers=headers)).status == 200
    assert telegram.downloads() == 2 and telegram.sets() == ["AnimatedEmojies"]


async def test_an_emoji_without_animation_keeps_its_plain_look(site, headers, telegram) -> None:
    for emoji in ("🦄", GONE, GONE):  # not in the set; in it, but its file cannot be had
        answer = await site.get(f"/w/api/anim/{key(emoji)}", headers=headers)
        assert answer.status == 404 and answer.headers["Cache-Control"] == "no-store"
    assert telegram.downloads() == 1  # the failed file is not asked again at once
    assert (await site.get("/w/api/anim/..%2Fsecret", headers=headers)).status == 404
    assert (await site.get(f"/w/api/anim/{key(HEART)}")).status == 401


async def test_a_set_that_cannot_be_read_leaves_emoji_plain_for_a_while(
    site, headers, telegram
) -> None:
    telegram.refuse = TelegramBadRequest(GetStickerSet(name="x"), "Bad Request: STICKERSET_INVALID")
    for _ in range(2):
        assert (await (await site.get("/w/api/anim", headers=headers)).json())["keys"] == []
        assert (await site.get(f"/w/api/anim/{key(HEART)}", headers=headers)).status == 404
    assert len(telegram.sets()) == 1


async def test_flood_control_is_waited_out(site, headers, telegram) -> None:
    telegram.refuse = TelegramRetryAfter(GetStickerSet(name="x"), "Too Many Requests", 0)
    assert (await (await site.get("/w/api/anim", headers=headers)).json())["keys"] == []
    telegram.refuse = None
    assert (await (await site.get("/w/api/anim", headers=headers)).json())["keys"]  # waited 0 s
    assert len(telegram.sets()) == 2


async def test_asking_for_new_animations_is_limited(site, headers, monkeypatch) -> None:
    monkeypatch.setattr(site.app[EMOJI_ASKS], "_per_address", 1)
    assert (await site.get(f"/w/api/anim/{key(HEART)}", headers=headers)).status == 200
    assert (await site.get(f"/w/api/anim/{key(THUMB)}", headers=headers)).status == 429
    assert (await site.get(f"/w/api/anim/{key(HEART)}", headers=headers)).status == 200  # kept
