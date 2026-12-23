"""«🎞 Пробники» for the player: the list and the files, with what a player may not see."""

import time
from pathlib import Path

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.games.new_game import SWITCH
from shop_bot.webapp import samples_api, signed
from tests.handlers.harness import TEST_TOKEN
from tests.webapp.conftest import ADMIN, PLAYER, auth, open_game
from tests.webapp.samples_helpers import VIDEO_BYTES, add_sample


@pytest.fixture
def config(tmp_path: Path) -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        webapp_url="https://games.test",
        admin_ids=frozenset({ADMIN}),
        samples_dir=tmp_path / "samples",
    )


async def _list(web: TestClient, user: int = PLAYER) -> dict:
    answer = await web.get("/api/samples", headers=auth(user))
    assert answer.status == 200
    return await answer.json()


async def test_a_player_sees_the_visible_samples_in_order_and_an_admin_sees_all(
    web: TestClient, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    root = config.samples_dir
    await add_sample(sessionmaker, root, "second", position=2)
    await add_sample(sessionmaker, root, "draft", position=1, visible=False)
    await add_sample(sessionmaker, root, "first", position=1, description="коротко")
    body = await _list(web)
    assert [s["title"] for s in body["samples"]] == ["first", "second"]
    assert "visible" not in body["samples"][0]
    assert body["samples"][0]["description"] == "коротко"
    assert body["buy_url"] == "https://t.me/shop_test_bot?start=videos"
    admin = await _list(web, ADMIN)
    assert [(s["title"], s["visible"]) for s in admin["samples"]] == [
        ("draft", False),
        ("first", True),
        ("second", True),
    ]


async def test_the_page_learns_the_language_the_admin_and_whether_there_is_a_game_to_go_back_to(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """The page opens without /api/state, also while the game is closed to the players."""
    await open_game(sessionmaker)
    async with sessionmaker() as session:
        await Uow(session).settings.set(SWITCH, "0")
        await session.commit()
    player, admin = await _list(web), await _list(web, ADMIN)
    assert [(b["lang"], b["admin"], b["game"]) for b in (player, admin)] == [
        ("ru", False, False),
        ("ru", True, True),
    ]
    async with sessionmaker() as session:
        await Uow(session).settings.set(SWITCH, "1")
        await session.commit()
    assert (await _list(web))["game"] is True


async def test_the_title_is_in_the_players_language_with_russian_as_the_fallback(
    web: TestClient, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await add_sample(sessionmaker, config.samples_dir, "Закат", titles={"en": "Sunset"})
    async with sessionmaker() as session:
        session.add(User(id=PLAYER, first_name="A", lang="de"))
        await session.commit()
    assert (await _list(web))["samples"][0]["title"] == "Sunset"  # de → en
    async with sessionmaker() as session:
        user = await Uow(session).users.get(PLAYER)
        assert user is not None
        user.lang = "ru"
        await session.commit()
    assert (await _list(web))["samples"][0]["title"] == "Закат"


async def test_the_file_plays_from_its_signed_address_with_ranges(
    web: TestClient, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await add_sample(sessionmaker, config.samples_dir, "clip")
    sample = (await _list(web))["samples"][0]
    whole = await web.get(sample["video"])
    assert whole.status == 200 and await whole.read() == VIDEO_BYTES
    assert whole.headers["Content-Type"] == "video/mp4"
    assert whole.headers["Accept-Ranges"] == "bytes"
    assert whole.headers["Cache-Control"] == "private, max-age=3600"
    part = await web.get(sample["video"], headers={"Range": "bytes=100-199"})
    assert part.status == 206 and await part.read() == VIDEO_BYTES[100:200]
    assert part.headers["Content-Range"] == f"bytes 100-199/{len(VIDEO_BYTES)}"
    assert (await web.get(sample["cover"])).status == 200


async def test_a_hidden_sample_is_not_given_to_a_player_even_with_an_address(
    web: TestClient, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    sample_id = await add_sample(sessionmaker, config.samples_dir, "draft", visible=False)
    assert (await _list(web))["samples"] == []
    url = samples_api.file_url(TEST_TOKEN, PLAYER)
    address = url(type("S", (), {"id": sample_id})(), "v-draft.mp4")
    assert (await web.get(address)).status == 404
    admin = (await _list(web, ADMIN))["samples"][0]
    assert (await web.get(admin["video"])).status == 200


async def test_a_forged_expired_or_wrong_address_gets_nothing(
    web: TestClient, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    sample_id = await add_sample(sessionmaker, config.samples_dir, "clip")
    good = (await _list(web))["samples"][0]["video"]
    old = signed.sign(samples_api.PURPOSE, TEST_TOKEN, PLAYER, 10, now=time.time() - 3600)
    owner = signed.sign(b"owner-js:", TEST_TOKEN, PLAYER, 600)  # another kind of address
    for bad in (
        f"{samples_api.MEDIA}{old}/{sample_id}/v-clip.mp4",
        f"{samples_api.MEDIA}{owner}/{sample_id}/v-clip.mp4",
        f"{samples_api.MEDIA}{'9' * 4400}.1.2/{sample_id}/v-clip.mp4",
        f"{samples_api.MEDIA}1.{'9' * 4400}.2/{sample_id}/v-clip.mp4",
        good.replace("/v-clip.mp4", "/c-other.jpg"),
        good.replace(f"/{sample_id}/", "/999/"),
        good.replace(f"/{sample_id}/", "/x1/"),
        good[:-6] + "%2E%2E%2Fbot.db",
    ):
        assert (await web.get(bad)).status == 404, bad


async def test_a_banned_player_gets_no_file(
    web: TestClient, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await add_sample(sessionmaker, config.samples_dir, "clip")
    video = (await _list(web))["samples"][0]["video"]
    async with sessionmaker() as session:
        user = await Uow(session).users.get(PLAYER)
        assert user is not None
        user.banned = True
        await session.commit()
    assert (await web.get(video)).status == 404


async def test_the_list_needs_the_mini_app_login(web: TestClient) -> None:
    assert (await web.get("/api/samples")).status == 401
