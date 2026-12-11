"""The web chat's site: signing in by code and by link, the chat through the API, the socket."""

from collections.abc import AsyncIterator

import pytest
from aiogram import Bot
from aiogram.types import BufferedInputFile
from aiohttp.test_utils import TestClient, TestServer
from pydantic import SecretStr
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.fsm_storage import DbStorage
from shop_bot.db.models.shop import User
from shop_bot.main import build_dispatcher
from shop_bot.repos.uow import Uow
from shop_bot.services import web_access, web_guests
from shop_bot.webapp.server import build_app
from shop_bot.webchat import auth, files, human, setup
from shop_bot.webchat.keys import ACTIONS, CHAT
from tests.handlers.harness import TEST_TOKEN, RecordingSession

BUYER = 6006
SITE = "https://games.test"


@pytest.fixture
def site_config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, webapp_url=SITE, admin_ids=frozenset({1}))


@pytest.fixture
async def site(
    site_config: Settings,
    sessionmaker: async_sessionmaker,
    tmp_path,
    monkeypatch: pytest.MonkeyPatch,
) -> AsyncIterator[TestClient]:
    monkeypatch.setattr(setup, "STORE_URL", f"sqlite+aiosqlite:///{tmp_path / 'web.db'}")
    async with sessionmaker() as session:
        session.add(User(id=BUYER, first_name="Вера", username="vera", lang="ru"))
        await session.commit()
    storage = DbStorage(f"sqlite+aiosqlite:///{tmp_path / 'fsm.db'}")
    dp = build_dispatcher(site_config, sessionmaker, storage=storage)
    bot = Bot(TEST_TOKEN, session=RecordingSession())
    app = build_app(site_config, sessionmaker, bot, None, dp)
    async with TestClient(TestServer(app)) as client:
        yield client
    await storage.close()


async def _code(maker: async_sessionmaker, user_id: int = BUYER) -> str:
    async with maker() as session:
        uow = Uow(session)
        code = await web_access.new_code(uow, user_id)
        await uow.commit()
    return code


async def _signed_in(site: TestClient, maker: async_sessionmaker) -> dict[str, str]:
    resp = await site.post("/w/api/login", json={"code": await _code(maker)})
    assert resp.status == 200
    return {"Authorization": f"wcs {(await resp.json())['session']}"}


async def test_the_page_comes_with_its_own_strict_policy(site: TestClient) -> None:
    resp = await site.get("/w/")
    assert resp.status == 200
    html = await resp.text()
    assert "{{v}}" not in html
    assert "script-src 'self'" in resp.headers["Content-Security-Policy"]
    asset = html.split('src="', 1)[1].split('"', 1)[0]
    assert (await site.get(asset)).status == 200
    assert (await site.get(asset.replace("chat.js", "../setup.py"))).status == 404
    assert (await site.get("/w", allow_redirects=False)).headers["Location"] == "/w/"


async def test_a_code_signs_in_and_a_wrong_one_does_not(
    site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    code = await _code(sessionmaker)
    assert (await site.post("/w/api/login", json={"code": "AAAA-BBBB-CCCC"})).status == 401
    resp = await site.post("/w/api/login", json={"code": code.lower().replace("-", " ")})
    assert resp.status == 200
    headers = {"Authorization": f"wcs {(await resp.json())['session']}"}
    me = await (await site.get("/w/api/me", headers=headers)).json()
    assert (me["name"], me["bot"], me["messages"]) == ("Вера", "shop_test_bot", [])
    assert (await site.get("/w/api/me")).status == 401


async def test_guessing_codes_is_slowed_down(site: TestClient) -> None:
    for _ in range(auth.PER_ADDRESS):
        assert (await site.post("/w/api/login", json={"code": "x"})).status == 401
    assert (await site.post("/w/api/login", json={"code": "x"})).status == 429


async def test_a_link_works_once(site: TestClient, sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        link = await web_access.login_link(uow, TEST_TOKEN, SITE, BUYER)
        await uow.commit()
    assert link.startswith(f"{SITE}/w/#login=")
    token = link.split("#login=", 1)[1]
    assert (await site.post("/w/api/link", json={"token": token})).status == 200
    assert (await site.post("/w/api/link", json={"token": token})).status == 401
    assert (await site.post("/w/api/link", json={"token": "forged"})).status == 401


async def test_signing_out_everywhere_ends_every_session(
    site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    one, two = await _signed_in(site, sessionmaker), await _signed_in(site, sessionmaker)
    assert (await site.post("/w/api/logout", headers=one, json={})).status == 200
    assert (await site.get("/w/api/me", headers=two)).status == 401


async def test_a_new_code_replaces_the_old(
    site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    headers = await _signed_in(site, sessionmaker)
    old = await _code(sessionmaker)
    new = (await (await site.post("/w/api/code", headers=headers, json={})).json())["code"]
    assert (await site.post("/w/api/login", json={"code": old})).status == 401
    assert (await site.post("/w/api/login", json={"code": new})).status == 200


async def test_a_banned_buyer_is_refused(
    site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    headers = await _signed_in(site, sessionmaker)
    async with sessionmaker() as session:
        (await session.get(User, BUYER)).banned = True
        await session.commit()
    resp = await site.get("/w/api/me", headers=headers)
    assert resp.status == 403
    assert (await resp.json())["message"] == "Доступ закрыт."


async def test_chatting_through_the_api(site: TestClient, sessionmaker: async_sessionmaker) -> None:
    headers = await _signed_in(site, sessionmaker)
    ops = (await (await site.post("/w/api/send", headers=headers, json={"text": "/start"})).json())[
        "ops"
    ]
    shown = [op for op in ops if op["op"] == "msg" and op["body"]["out"]]
    assert shown and shown[-1]["body"]["rows"]
    button = shown[-1]["body"]["rows"][0][0]
    pressed = {"id": shown[-1]["id"], "data": button["data"]}
    assert (await site.post("/w/api/press", headers=headers, json=pressed)).status == 200
    forged = {"id": shown[-1]["id"], "data": "admin:anything"}
    assert (await site.post("/w/api/press", headers=headers, json=forged)).status == 409
    assert (await site.post("/w/api/press", headers=headers, json={"id": "1"})).status == 400
    history = (await (await site.get("/w/api/me", headers=headers)).json())["messages"]
    assert history


async def test_games_open_signed_in_only_on_the_shop_site(
    site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    headers = await _signed_in(site, sessionmaker)
    resp = await site.post("/w/api/play", headers=headers, json={"url": f"{SITE}/?p=wheel"})
    assert (await resp.json())["url"].startswith(f"{SITE}/?p=wheel#dc=")
    elsewhere = {"url": "https://games.test.evil.com/"}
    assert (await site.post("/w/api/play", headers=headers, json=elsewhere)).status == 400


async def test_a_file_is_served_by_its_signed_address(site: TestClient) -> None:
    ref = files.ref_of(BufferedInputFile(b"\xff\xd8\xff\xe0 picture", filename="p.jpg"))
    token = files.token_for(TEST_TOKEN, ref, "photo")
    resp = await site.get(f"/w/file/{token}")
    assert resp.status == 200
    assert resp.headers["Content-Type"] == "image/jpeg"
    assert (await site.get(f"/w/file/{token}x")).status == 404


async def test_the_socket_needs_a_session_and_then_gets_what_the_bot_sends(
    site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    rejected = await site.ws_connect("/w/ws")
    await rejected.send_json({"session": "nope"})
    await rejected.receive()
    assert rejected.close_code == 4401
    token = (await _signed_in(site, sessionmaker))["Authorization"].removeprefix("wcs ")
    socket = await site.ws_connect("/w/ws")
    await socket.send_json({"session": token})
    assert (await socket.receive_json())["op"] == "ready"
    await site.app[CHAT].toast(BUYER, "Оплата получена", alert=True)
    assert await socket.receive_json() == {"op": "toast", "text": "Оплата получена", "alert": True}
    await socket.close()


async def test_start_makes_a_guest_who_can_move_to_telegram(
    site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    resp = await site.post("/w/api/guest", json={})
    assert resp.status == 200
    guest = {"Authorization": f"wcs {(await resp.json())['session']}"}
    me = await (await site.get("/w/api/me", headers=guest)).json()
    assert me["guest"] is True and me["name"] == ""
    assert me["telegram"].startswith("https://t.me/shop_test_bot?start=web_")
    start = me["telegram"].split("?start=", 1)[1]
    guest_id = web_guests.guest_of(TEST_TOKEN, start)
    assert guest_id is not None

    async with sessionmaker() as session:
        uow = Uow(session)
        assert await web_guests.merge(uow, guest_id, BUYER)
        await uow.commit()
    moved = await site.get("/w/api/me", headers=guest)
    assert moved.status == 401
    body = await moved.json()
    assert body["error"] == "moved"
    buyer = {"Authorization": f"wcs {body['session']}"}
    me = await (await site.get("/w/api/me", headers=buyer)).json()
    assert me["guest"] is False and me["name"] == "Вера"
    assert me["telegram"] == "https://t.me/shop_test_bot"


async def test_new_guests_from_one_address_are_limited(site: TestClient) -> None:
    headers = {"CF-Connecting-IP": "10.1.1.1"}
    for _ in range(auth.GUESTS_PER_ADDRESS):
        assert (await site.post("/w/api/guest", json={}, headers=headers)).status == 200
    assert (await site.post("/w/api/guest", json={}, headers=headers)).status == 429


async def test_signing_in_asks_for_the_robot_check_when_it_is_set(
    site: TestClient,
    site_config: Settings,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    assert (await (await site.get("/w/api/hello")).json())["check"] == ""
    monkeypatch.setattr(site_config, "turnstile_site_key", "site-key")
    monkeypatch.setattr(site_config, "turnstile_secret", SecretStr("secret"))
    asked: list[tuple[str, str, str]] = []

    async def ask(secret: str, answer: str, address: str) -> dict:
        asked.append((secret, answer, address))
        return {"success": answer == "good", "error-codes": ["invalid-input-response"]}

    monkeypatch.setattr(human, "_ask", ask)
    assert (await (await site.get("/w/api/hello")).json())["check"] == "site-key"
    headers = {"CF-Connecting-IP": "10.2.2.2"}
    no_token = {"check": "", "why": "error 600010"}
    assert (await site.post("/w/api/guest", json=no_token, headers=headers)).status == 403
    assert (await site.post("/w/api/guest", json={"check": "bad"}, headers=headers)).status == 403
    assert (await site.post("/w/api/guest", json={"check": "good"}, headers=headers)).status == 200
    assert (await site.post("/w/api/login", json={"code": "x"}, headers=headers)).status == 403
    wrong_code = {"code": "x", "check": "good"}
    assert (await site.post("/w/api/login", json=wrong_code, headers=headers)).status == 401
    assert asked[0] == ("secret", "bad", "10.2.2.2")
    refusals = [r.getMessage() for r in caplog.records if "Turnstile" in r.getMessage()]
    assert any("error 600010" in line for line in refusals)
    assert any("invalid-input-response" in line for line in refusals)


async def test_cloudflare_out_of_reach_does_not_close_the_shop(
    site: TestClient, site_config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(site_config, "turnstile_site_key", "site-key")
    monkeypatch.setattr(site_config, "turnstile_secret", SecretStr("secret"))

    async def ask(secret: str, token: str, address: str) -> dict:
        raise TimeoutError

    monkeypatch.setattr(human, "_ask", ask)
    assert (await site.post("/w/api/guest", json={"check": "any"})).status == 200


async def test_a_user_who_floods_is_slowed_down(
    site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    headers = await _signed_in(site, sessionmaker)
    assert (await site.post("/w/api/send", headers=headers, json={"text": "hi"})).status == 200
    for _ in range(auth.ACTIONS_PER_USER - 1):
        site.app[ACTIONS].allow(str(BUYER))
    refused = await site.post("/w/api/send", headers=headers, json={"text": "hi"})
    assert refused.status == 429 and (await refused.json())["message"]
    pressed = await site.post("/w/api/press", headers=headers, json={"id": 1, "data": "x"})
    assert pressed.status == 429
