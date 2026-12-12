"""The page's sockets end with its session: «Выйти на всех устройствах», a ban, a session of an
older version, a guest gone to Telegram. One account keeps a few, the server a bounded number."""

import asyncio
import time

import pytest
from aiohttp import ClientWebSocketResponse, WSMsgType
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services import web_access, web_guests
from shop_bot.webapp.keys import BOT
from shop_bot.webchat import hub
from shop_bot.webchat.guests import Adoption
from shop_bot.webchat.keys import CHAT
from tests.handlers.harness import TEST_TOKEN
from tests.webchat.conftest import BUYER


async def _session(site: TestClient, maker: async_sessionmaker) -> str:
    async with maker() as session:
        uow = Uow(session)
        code = await web_access.new_code(uow, BUYER)
        await uow.commit()
    return (await (await site.post("/w/api/login", json={"code": code})).json())["session"]


async def _socket(site: TestClient, session: str) -> ClientWebSocketResponse:
    socket = await site.ws_connect("/w/ws")
    await socket.send_json({"session": session})
    assert (await socket.receive_json(timeout=5))["op"] == "ready"
    return socket


async def _closed(socket: ClientWebSocketResponse) -> int | None:
    """The close code of a socket the server closes; an op instead fails the test."""
    message = await socket.receive(timeout=5)
    assert message.type in (WSMsgType.CLOSE, WSMsgType.CLOSED, WSMsgType.CLOSING), message
    return socket.close_code


async def test_log_out_everywhere_closes_the_open_pages(
    site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    session = await _session(site, sessionmaker)
    socket = await _socket(site, session)
    out = await site.post("/w/api/logout", headers={"Authorization": f"wcs {session}"})
    assert out.status == 200
    assert await _closed(socket) == hub.ENDED


async def _ban(uow: Uow) -> None:
    await uow.users.set_banned(BUYER, True)


async def _log_out_elsewhere(uow: Uow) -> None:
    await web_access.log_out_all(uow, BUYER)  # as the bot's own «выйти» does, not this site


@pytest.mark.parametrize("change", [_ban, _log_out_elsewhere], ids=["banned", "logged out"])
async def test_a_page_whose_session_ended_gets_nothing_more(
    site: TestClient, sessionmaker: async_sessionmaker, change
) -> None:
    socket = await _socket(site, await _session(site, sessionmaker))
    async with sessionmaker() as session:
        uow = Uow(session)
        await change(uow)
        await uow.commit()
    await site.app[CHAT].toast(BUYER, "Оплата получена", alert=False)
    assert await _closed(socket) == hub.ENDED


async def test_a_guest_gone_to_telegram_hears_so_and_its_page_closes(site: TestClient) -> None:
    session = (await (await site.post("/w/api/guest", json={})).json())["session"]
    me = await (await site.get("/w/api/me", headers={"Authorization": f"wcs {session}"})).json()
    guest_id = web_guests.guest_of(TEST_TOKEN, me["telegram"].split("?start=", 1)[1])
    assert guest_id is not None
    socket = await _socket(site, session)
    await Adoption(site.app[CHAT]).adopted(site.app[BOT], guest_id, BUYER)
    assert (await socket.receive_json(timeout=5)) == {"op": "moved"}
    await _closed(socket)


async def test_an_account_keeps_a_few_pages_open_the_oldest_closes(
    site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    session = await _session(site, sessionmaker)
    sockets = [await _socket(site, session) for _ in range(hub.PER_USER)]
    newest = await _socket(site, session)
    assert await _closed(sockets[0]) == hub.TOO_MANY
    await site.app[CHAT].toast(BUYER, "ещё здесь", alert=False)
    for socket in [*sockets[1:], newest]:
        assert (await socket.receive_json(timeout=5))["op"] == "toast"


async def test_the_server_keeps_a_bounded_number_of_sockets(
    site: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(hub, "TOTAL", 2)
    session = await _session(site, sessionmaker)
    kept = [await _socket(site, session) for _ in range(2)]
    refused = await site.ws_connect("/w/ws")
    await refused.send_json({"session": session})
    assert await _closed(refused) == hub.BUSY
    assert all(not socket.closed for socket in kept)


async def test_stopping_the_server_does_not_wait_for_open_pages(
    site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """A deploy stops the bot: an open page must not hold it (aiohttp waits for its handler)."""
    socket = await _socket(site, await _session(site, sessionmaker))
    reading = asyncio.create_task(socket.receive(timeout=30))  # the page answers the close
    started = time.monotonic()
    await site.server.close()
    assert time.monotonic() - started < 5
    await asyncio.wait_for(reading, 5)
