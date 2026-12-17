import asyncio
from collections.abc import Iterator
from urllib.parse import parse_qs, urlsplit

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services import discord_video
from shop_bot.webapp import discord_login as login
from shop_bot.webapp.auth import InitDataError
from shop_bot.webapp.keys import TASKS
from tests.handlers.harness import TEST_TOKEN
from tests.unit.discord_ui.archive_fakes import Recorder, buyer, discord_stock
from tests.webapp.conftest import open_game

DISCORD_ID = 2**54 + 12345
NOW = 1_000_000.0
OTHER_TOKEN = "2:other"  # noqa: S105 - fake token


@pytest.fixture(autouse=True)
def no_sender() -> Iterator[None]:
    yield
    discord_video.set_sender(None)


def _link_path(user_id: int = DISCORD_ID) -> str:
    url = login.login_url("https://games.test", TEST_TOKEN, user_id)
    assert url.startswith("https://games.test/auth/discord?t=")
    return url.removeprefix("https://games.test")


async def _session(web: TestClient, user_id: int = DISCORD_ID) -> str:
    resp = await web.get(_link_path(user_id), allow_redirects=False)
    assert resp.status == 302
    location = resp.headers["Location"]
    assert location.startswith("/next/#dc=")
    return location.removeprefix("/next/#dc=")


def _auth(session: str) -> dict[str, str]:
    return {"Authorization": f"dcs {session}"}


def test_a_link_names_its_user_and_expires() -> None:
    token = login.issue(TEST_TOKEN, login.LINK, DISCORD_ID, 300, now=NOW)
    assert login.verify(TEST_TOKEN, login.LINK, token, now=NOW + 299).user_id == DISCORD_ID
    with pytest.raises(InitDataError, match="expired"):
        login.verify(TEST_TOKEN, login.LINK, token, now=NOW + 301)


def test_a_forged_or_foreign_token_is_rejected() -> None:
    token = login.issue(TEST_TOKEN, login.LINK, DISCORD_ID, 300, now=NOW)
    forged = token.replace(f".{DISCORD_ID}.", ".1.", 1)
    for bad in (forged, "", "x.y", token + "0"):
        with pytest.raises(InitDataError):
            login.verify(TEST_TOKEN, login.LINK, bad, now=NOW)
    with pytest.raises(InitDataError):
        login.verify(OTHER_TOKEN, login.LINK, token, now=NOW)


def test_a_link_is_not_a_session_and_back() -> None:
    link = login.issue(TEST_TOKEN, login.LINK, DISCORD_ID, 300, now=NOW)
    session = login.issue(TEST_TOKEN, login.SESSION, DISCORD_ID, 300, now=NOW)
    with pytest.raises(InitDataError, match="wrong"):
        login.verify(TEST_TOKEN, login.SESSION, link, now=NOW)
    with pytest.raises(InitDataError, match="wrong"):
        login.verify(TEST_TOKEN, login.LINK, session, now=NOW)


def test_a_link_works_once() -> None:
    used = login.UsedLinks()
    claims = login.verify(TEST_TOKEN, login.LINK, login.issue(TEST_TOKEN, login.LINK, 1, 300))
    assert used.take(claims) and not used.take(claims)
    assert used.take(claims, now=claims.expires + 1)  # forgotten once it has expired anyway


def test_the_login_url_carries_a_verifiable_token() -> None:
    query = parse_qs(urlsplit(_link_path()).query)
    assert login.verify(TEST_TOKEN, login.LINK, query["t"][0]).user_id == DISCORD_ID


async def test_the_link_trades_for_a_session_that_opens_the_api(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        uow.add(User(id=DISCORD_ID, first_name="Anna"))
        await uow.commit()
    resp = await web.get("/api/state", headers=_auth(await _session(web)))
    assert resp.status == 200
    assert (await resp.json())["tries"]["methods"] == []


async def test_a_link_cannot_be_used_twice(web: TestClient) -> None:
    path = _link_path()
    assert (await web.get(path, allow_redirects=False)).status == 302
    again = await web.get(path, allow_redirects=False)
    assert again.status == 403 and "Discord" in await again.text()


@pytest.mark.parametrize("path", ["/auth/discord", "/auth/discord?t=garbage"])
async def test_a_missing_or_bad_link_is_refused(web: TestClient, path: str) -> None:
    assert (await web.get(path, allow_redirects=False)).status == 403


async def test_a_link_is_not_accepted_as_a_session(web: TestClient) -> None:
    token = login.issue(TEST_TOKEN, login.LINK, DISCORD_ID, 300)
    assert (await web.get("/api/state", headers=_auth(token))).status == 401


async def test_an_expired_or_forged_session_is_refused(web: TestClient) -> None:
    old = login.issue(TEST_TOKEN, login.SESSION, DISCORD_ID, -1)
    other = login.issue(OTHER_TOKEN, login.SESSION, DISCORD_ID, 300)
    for token in (old, other, "garbage"):
        assert (await web.get("/api/state", headers=_auth(token))).status == 401


async def test_a_discord_player_cannot_buy_tries_with_telegram_money(web: TestClient) -> None:
    session = await _session(web)
    resp = await web.post(
        "/api/tries/buy", headers=_auth(session), json={"count": 1, "method": "stars"}
    )
    assert resp.status == 400 and "Discord" in (await resp.json())["message"]


async def test_a_discord_player_plays_and_the_prize_reaches_their_dms(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, _ = await open_game(sessionmaker, prizes=((2, 1),), links=0)
    await discord_stock(sessionmaker, 3)
    await buyer(sessionmaker, DISCORD_ID)
    videos = Recorder()
    discord_video.set_sender(videos)
    session = await _session(web)
    body = {"game_id": game_id, "tier_id": None, "request_id": "req-discord-1"}
    resp = await web.post("/api/play", headers=_auth(session), json=body)
    assert resp.status == 200, await resp.text()
    assert (await resp.json())["videos"] == 2
    await asyncio.gather(*web.app[TASKS])
    assert videos.calls and {call[0] for call in videos.calls} == {DISCORD_ID}
