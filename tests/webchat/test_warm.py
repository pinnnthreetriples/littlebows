"""The emoji of the bot's screens drawn ahead in the background (warm.py)."""

import asyncio
import logging
from collections.abc import AsyncIterator

import pytest
from aiogram.exceptions import TelegramNetworkError
from aiogram.methods import GetFile
from aiohttp import ClientPayloadError
from aiohttp.test_utils import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.content import Button, Screen
from shop_bot.services.seed_buttons import BACK_ICON
from shop_bot.webchat import animated, emoji, warm
from shop_bot.webchat.keys import ANIMATED, CHAT
from tests.webchat.test_animated import FIRST, HEART, SECOND, THUMB, SetTelegram
from tests.webchat.test_emoji import PICTURE, served

KNOWN = {"1f1ec-1f1e7", "1f468-200d-1f4bb", "1f468", "31-20e3", "2764", "1f44d"}


def test_the_emoji_of_a_text_are_found_the_longest_first() -> None:
    text = "🇬🇧 English · 👨‍💻 1️⃣ ❤️❤ ok © «x» — 🦄 👍🏽"
    found = warm.emoji_keys(text, KNOWN)
    assert found == ["1f1ec-1f1e7", "1f468-200d-1f4bb", "31-20e3", "2764", "2764", "1f44d"]
    assert warm.emoji_keys("Привет, мир! 123 #1", KNOWN) == []


def test_a_label_the_owner_translated_is_read_too() -> None:
    """It is stored as {"text", "manual", "src"}, an automatic one as a plain string."""
    own = {"text": "👑 Plans", "manual": True, "src": "5d5436e145a0"}
    button = Button(text="Тарифы", texts={"en": own, "de": "👍 Tarife"}, action="noop")
    screen = Screen(key="x", text="", texts={}, entities=[], buttons=[button])
    assert warm.texts(screen) == ["", "Тарифы", "👑 Plans", "👍 Tarife"]
    assert warm.wanted([screen], {"1f451", "1f44d"})[0] == ["1f451", "1f44d"]


@pytest.fixture
async def site(
    sessionmaker: async_sessionmaker, tmp_path, monkeypatch: pytest.MonkeyPatch
) -> AsyncIterator[tuple[TestClient, SetTelegram]]:
    monkeypatch.setattr(animated, "SETS", (FIRST, SECOND))
    telegram = SetTelegram()
    async with served(sessionmaker, tmp_path, monkeypatch, telegram) as client:
        # Called by the test itself: the one the start runs waits START_SECONDS, longer than this.
        monkeypatch.setattr(warm, "START_SECONDS", 0)
        monkeypatch.setattr(warm, "PAUSE_SECONDS", 0)
        yield client, telegram


async def _screen_with(sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        screen = await session.scalar(select(Screen).where(Screen.key == "main"))
        assert screen is not None
        screen.text = f"Привет {HEART}"
        screen.texts = {"en": {"text": f"Hi {THUMB}", "entities": []}}
        session.add(Button(screen_id=screen.id, text="x", action="noop", icon_emoji_id=PICTURE))
        await session.commit()


async def test_the_screens_emoji_are_drawn_one_by_one_and_kept(site, sessionmaker, caplog) -> None:
    client, telegram = site
    await _screen_with(sessionmaker)
    (emoji.CACHE.parent / "u2764.json").parent.mkdir(parents=True, exist_ok=True)
    (emoji.CACHE.parent / "u2764.json").write_text("{}")  # what the older drawing kept
    with caplog.at_level(logging.INFO, logger=warm.__name__):
        await warm.warm(sessionmaker, client.app[ANIMATED], client.app[CHAT].store)
    kept = {p.name for p in emoji.CACHE.iterdir()}
    assert kept >= {f"{PICTURE}.webp", "u2764.webp", "u1f44d.webp"}  # and the seeded screens' 🎰
    assert [p.name for p in emoji.CACHE.parent.iterdir()] == [emoji.CACHE.name]
    downloads = telegram.downloads()
    assert downloads.index("heart") < downloads.index("thumb")  # in the screens' order
    assert f"Web chat emoji drawn ahead: {len(kept)} new of" in caplog.text
    await warm.warm(sessionmaker, client.app[ANIMATED], client.app[CHAT].store)
    assert telegram.downloads() == downloads  # kept: nothing is asked again


async def test_a_failure_is_only_logged(site, sessionmaker, monkeypatch, caplog) -> None:
    client, _telegram = site

    async def broken() -> list[str]:
        raise RuntimeError("no sets")

    monkeypatch.setattr(client.app[ANIMATED], "keys", broken)
    with caplog.at_level(logging.ERROR, logger=warm.__name__):
        await warm.warm(sessionmaker, client.app[ANIMATED], client.app[CHAT].store)
    assert "Web chat emoji not drawn ahead" in caplog.text


async def test_the_start_does_not_wait_for_it(sessionmaker, tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(animated, "SETS", (FIRST, SECOND))
    telegram = SetTelegram()
    async with served(sessionmaker, tmp_path, monkeypatch, telegram) as client:
        assert (await client.get("/w/")).status == 200
        await asyncio.sleep(0)
        assert telegram.sets() == []  # still waiting START_SECONDS


async def test_the_screens_custom_emoji_are_noted_as_the_bots(site, sessionmaker) -> None:
    client, _telegram = site
    store = client.app[CHAT].store
    assert not await store.knows(BACK_ICON)
    await warm.warm(sessionmaker, client.app[ANIMATED], store)
    assert await store.knows(BACK_ICON)  # the back buttons' premium arrow: served before shown


async def test_one_emoji_that_fails_does_not_end_the_drawing(
    site, sessionmaker, monkeypatch, caplog
) -> None:
    client, _telegram = site
    await _screen_with(sessionmaker)
    animations = client.app[ANIMATED]
    real = animations.path

    async def path(key: str):
        if key == "2764":
            raise RuntimeError("no drawing")
        return await real(key)

    monkeypatch.setattr(animations, "path", path)
    with caplog.at_level(logging.INFO, logger=warm.__name__):
        await warm.warm(sessionmaker, animations, client.app[CHAT].store)
    kept = {p.name for p in emoji.CACHE.glob("*")}
    assert kept >= {f"{PICTURE}.webp", "u1f44d.webp"} and "u2764.webp" not in kept
    errors = [r.getMessage() for r in caplog.records if r.levelno >= logging.ERROR]
    assert errors == ["Web chat emoji u2764 not drawn ahead"]


@pytest.mark.parametrize(
    "error",
    [
        TelegramNetworkError(GetFile(file_id="f"), "down"),
        ClientPayloadError("cut short"),
        TimeoutError(),
    ],
    ids=["telegram", "connection", "timeout"],
)
async def test_telegram_being_down_is_no_error_report(
    error: Exception, tmp_path, monkeypatch, caplog
) -> None:
    monkeypatch.setattr(emoji, "CACHE", tmp_path)
    monkeypatch.setattr(warm, "PAUSE_SECONDS", 0)

    async def down():
        raise error

    async def up():
        return tmp_path

    with caplog.at_level(logging.INFO, logger=warm.__name__):
        assert await warm._draw([("u1", down), ("u2", up)]) == 1
    assert [r.levelname for r in caplog.records] == ["INFO"]
