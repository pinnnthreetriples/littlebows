"""The emoji pictures as Cloudflare and the browser keep them: an address with the drawing's
version and a file extension, a year's cache for a picture and none for a refusal, an ETag that
never changes, and the old drawing's files removed."""

import os
import time
from collections.abc import AsyncIterator

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.webchat import emoji, render
from tests.webchat.test_emoji import ANIMATED, LASTING, PICTURE, EmojiTelegram, custom, served


@pytest.fixture
def telegram() -> EmojiTelegram:
    return EmojiTelegram()


@pytest.fixture
async def site(
    sessionmaker: async_sessionmaker, tmp_path, monkeypatch: pytest.MonkeyPatch, telegram
) -> AsyncIterator[TestClient]:
    async with served(sessionmaker, tmp_path, monkeypatch, telegram) as client:
        yield client


def test_the_address_names_the_drawing_and_ends_in_an_extension() -> None:
    assert custom("101") == "/w/emoji/v2/custom/101.webp"
    assert render.VERSION == 2


async def test_a_picture_is_kept_a_year_and_a_refusal_never(site) -> None:
    for asked in (custom(PICTURE), "/w/emoji/v2/anim/1f600.webp"):
        answer = await site.get(asked)
        lasting = answer.status == 200
        assert answer.headers["Cache-Control"] == (LASTING if lasting else "no-store"), asked
    assert (await site.get("/w/emoji/v2/custom/12ab.webp")).headers["Cache-Control"] == "no-store"
    assert (await site.get("/w/emoji/v1/custom/101.webp")).status == 404  # another drawing


async def test_the_old_address_still_answers_a_page_opened_before(site) -> None:
    old = await site.get(f"/w/emoji/custom/{ANIMATED}")
    assert old.status == 200 and old.headers["Content-Type"] == "image/webp"
    assert await old.read() == await (await site.get(custom(ANIMATED))).read()


async def test_the_etag_never_changes_and_a_use_is_noted_once_a_day(site) -> None:
    first = await site.get(custom(PICTURE))
    path = emoji.CACHE / f"{PICTURE}.webp"
    made = path.stat().st_mtime_ns
    for _ in range(3):
        again = await site.get(custom(PICTURE))
        assert again.headers["ETag"] == first.headers["ETag"]
    long_ago = time.time() - 2 * emoji.USED_SECONDS
    os.utime(path, ns=(int(long_ago * 1e9), made))
    later = await site.get(custom(PICTURE))
    assert later.headers["ETag"] == first.headers["ETag"]
    assert path.stat().st_mtime_ns == made
    assert path.stat().st_atime > time.time() - 60  # noted: it goes last when space is needed


def test_a_recent_use_is_not_written_again(tmp_path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(emoji, "CACHE", tmp_path)
    path = tmp_path / "u1f600.webp"
    path.write_bytes(b"RIFF")
    an_hour_ago = time.time() - 3600
    os.utime(path, (an_hour_ago, an_hour_ago))
    assert emoji.kept("u1f600") == path
    assert path.stat().st_atime == pytest.approx(an_hour_ago, abs=1)
    assert emoji.kept("u2764") is None


def test_what_an_older_drawing_kept_is_removed(tmp_path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(emoji, "CACHE", tmp_path / "web_emoji" / "v2")
    emoji.CACHE.mkdir(parents=True)
    (emoji.CACHE / "101.webp").write_bytes(b"new")
    for old in ("101.webp", "u1f353.json", "202.webm", "v1/303.webp"):
        (emoji.CACHE.parent / old).parent.mkdir(exist_ok=True)
        (emoji.CACHE.parent / old).write_bytes(b"old")
    emoji.forget_old()
    assert [p.name for p in emoji.CACHE.parent.iterdir()] == ["v2"]
    assert [p.name for p in emoji.CACHE.iterdir()] == ["101.webp"]
    monkeypatch.setattr(emoji, "CACHE", tmp_path / "nothing" / "v2")
    emoji.forget_old()  # nothing kept yet: nothing to do
