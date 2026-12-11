"""Ordinary emoji animated on the site: Telegram's set AnimatedEmojies and, for the emoji it lacks,
a custom emoji set drawn alike, read through the shop bot, their stickers kept on disk like the
custom emoji."""

import asyncio
import gzip
import json
import logging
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
from shop_bot.webchat.keys import ANIMATED, EMOJI_ASKS
from tests.webchat.test_emoji import EmojiTelegram, served
from tests.webchat.test_routes import _signed_in

HEART, THUMB, GONE, SLOT, GIFT, BACK = "❤️", "👍", "🙈", "🎰", "🎁", "⬅️"
FIRST, SECOND = "AnimatedEmojies", "RestrictedEmoji"
LOTTIE = {"v": "5.5.2", "fr": 60, "w": 512, "h": 512, "layers": []}


def _sticker(emoji: str, file_id: str, **kind: bool) -> Sticker:
    return Sticker(
        file_id=file_id,
        file_unique_id=f"u{file_id}",
        type="custom_emoji" if kind else "regular",
        width=512,
        height=512,
        is_animated=kind.get("is_animated", not kind.get("is_video")),
        is_video=kind.get("is_video", False),
        needs_repainting=kind.get("needs_repainting"),
        emoji=emoji,
    )


# AnimatedEmojies: ❤ written without U+FE0F, 👍 twice, 🙈 whose file is gone. The custom emoji
# set: its own 👍 (the first set's wins), 🎰 as a video, and two that are no animation of theirs.
STICKERS = {
    FIRST: [
        _sticker("❤", "heart"),
        _sticker(THUMB, "thumb"),
        _sticker(THUMB, "thumb-again"),
        _sticker(GONE, "gone"),
    ],
    SECOND: [
        _sticker(THUMB, "thumb-custom", is_animated=True),
        _sticker(SLOT, "slot", is_video=True),
        _sticker(GIFT, "gift-flat", is_animated=False),
        _sticker(BACK, "back-mono", is_animated=True, needs_repainting=True),
    ],
}


class SetTelegram(EmojiTelegram):
    """Telegram with both sets; `refuse` makes the sets it names unreadable."""

    refuse: dict[str, Exception]
    files = EmojiTelegram.files | {
        "heart": gzip.compress(json.dumps(LOTTIE).encode()),
        "thumb": gzip.compress(json.dumps(LOTTIE | {"nm": "first"}).encode()),
        "slot": b"\x1aE\xdf\xa3 webm",
    }

    def __init__(self) -> None:
        super().__init__()
        self.refuse = {}

    async def make_request(self, bot: Bot, method: TelegramMethod[Any], timeout: int | None = None):
        if isinstance(method, GetStickerSet):
            self.calls.append(method)
            if method.name in self.refuse:
                raise self.refuse[method.name]
            kind = "regular" if method.name == FIRST else "custom_emoji"
            return StickerSet(
                name=method.name, title="Emoji", sticker_type=kind, stickers=STICKERS[method.name]
            )
        return await super().make_request(bot, method, timeout)

    def sets(self) -> list[str]:
        return [c.name for c in self.calls if isinstance(c, GetStickerSet)]

    def downloads(self) -> int:
        return sum(isinstance(c, GetFile) for c in self.calls)


@pytest.fixture
def telegram(monkeypatch: pytest.MonkeyPatch) -> SetTelegram:
    monkeypatch.setattr(animated, "SETS", (FIRST, SECOND))
    return SetTelegram()


def test_telegrams_own_set_comes_first_and_each_set_once() -> None:
    assert animated.SETS[:2] == ("AnimatedEmojies", "RestrictedEmoji")
    assert len(set(animated.SETS)) == len(animated.SETS)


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
        assert answer.status == 200 and answer.headers["Cache-Control"] == "private, max-age=3600"
        assert (await answer.json())["keys"] == sorted(map(key, (HEART, THUMB, GONE, SLOT)))
    assert telegram.sets() == [FIRST, SECOND]


async def test_an_emoji_the_first_set_lacks_moves_as_the_next_set_draws_it(
    site, headers, telegram, caplog
) -> None:
    with caplog.at_level(logging.INFO, logger=animated.__name__):
        slot = await site.get(f"/w/api/anim/{key(SLOT)}", headers=headers)
    assert slot.status == 200 and slot.headers["Content-Type"] == "video/webm"
    assert await slot.read() == b"\x1aE\xdf\xa3 webm"
    thumb = await site.get(f"/w/api/anim/{key(THUMB)}", headers=headers)
    assert (await thumb.json())["nm"] == "first"  # AnimatedEmojies' own 👍
    for flat in (GIFT, BACK):  # a picture; one repainted in the text's colour
        assert (await site.get(f"/w/api/anim/{key(flat)}", headers=headers)).status == 404
    said = [r.getMessage() for r in caplog.records]
    assert f"Animated emoji set {FIRST}: 3 emoji" in said
    assert f"Animated emoji set {SECOND}: 1 emoji" in said


async def test_a_set_that_cannot_be_read_does_not_stop_the_others(
    site, headers, telegram, caplog
) -> None:
    telegram.refuse = {FIRST: TelegramBadRequest(GetStickerSet(name=FIRST), "STICKERSET_INVALID")}
    with caplog.at_level(logging.INFO, logger=animated.__name__):
        answer = await site.get("/w/api/anim", headers=headers)
    assert (await answer.json())["keys"] == sorted([key(THUMB), key(SLOT)])
    warned = [r for r in caplog.records if r.levelno == logging.WARNING]
    assert [r.getMessage().split(":")[0] for r in warned] == [
        f"Animated emoji set {FIRST} not read"
    ]
    custom = await site.get(f"/w/api/anim/{key(THUMB)}", headers=headers)
    assert custom.status == 404  # the custom set's 👍 has no file here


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
    assert telegram.downloads() == 2 and telegram.sets() == [FIRST, SECOND]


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
    refused = TelegramBadRequest(GetStickerSet(name="x"), "Bad Request: STICKERSET_INVALID")
    telegram.refuse = dict.fromkeys(animated.SETS, refused)
    for _ in range(2):
        answer = await site.get("/w/api/anim", headers=headers)
        assert answer.status == 503 and answer.headers["Cache-Control"] == "no-store"
        assert (await answer.json())["keys"] == []
        assert (await site.get(f"/w/api/anim/{key(HEART)}", headers=headers)).status == 404
    assert telegram.sets() == [FIRST, SECOND]


async def test_flood_control_is_waited_out(site, headers, telegram) -> None:
    telegram.refuse = {FIRST: TelegramRetryAfter(GetStickerSet(name="x"), "Too Many Requests", 0)}
    assert (await (await site.get("/w/api/anim", headers=headers)).json())["keys"] == []
    telegram.refuse = {}
    assert (await (await site.get("/w/api/anim", headers=headers)).json())["keys"]  # waited 0 s
    assert telegram.sets() == [FIRST, SECOND, FIRST, SECOND]


async def test_asking_for_new_animations_is_limited(site, headers, monkeypatch) -> None:
    monkeypatch.setattr(site.app[EMOJI_ASKS], "_per_address", 1)
    assert (await site.get(f"/w/api/anim/{key(HEART)}", headers=headers)).status == 200
    assert (await site.get(f"/w/api/anim/{key(THUMB)}", headers=headers)).status == 429
    assert (await site.get(f"/w/api/anim/{key(HEART)}", headers=headers)).status == 200  # kept


async def test_a_set_that_fails_later_keeps_what_it_gave(site, headers, telegram) -> None:
    every = sorted(map(key, (HEART, THUMB, GONE, SLOT)))
    assert (await (await site.get("/w/api/anim", headers=headers)).json())["keys"] == every
    site.app[ANIMATED]._fresh_until = 0  # a day later
    telegram.refuse = {FIRST: TelegramBadRequest(GetStickerSet(name=FIRST), "STICKERSET_INVALID")}
    assert (await (await site.get("/w/api/anim", headers=headers)).json())["keys"] == every
    assert telegram.sets() == [FIRST, SECOND, FIRST, SECOND]
