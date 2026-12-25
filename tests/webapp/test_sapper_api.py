"""«Сапёр» over the API: who sees it, the owner's switch, a play's answer, the last play."""

from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from tests.sapper_on import sapper_on
from tests.webapp.conftest import ADMIN, PLAYER, auth, open_game
from tests.webapp.contract_shapes import check


async def _kinds(web: TestClient, user_id: int) -> list[str]:
    body = await (await web.get("/api/state", headers=auth(user_id))).json()
    return [g["kind"] for g in body["games"]]


async def _switch(web: TestClient, user_id: int, on: bool) -> tuple[int, dict]:
    resp = await web.patch(
        "/api/admin/settings", json={"sapper_enabled": on}, headers=auth(user_id)
    )
    return resp.status, await resp.json()


async def test_the_owners_switch_opens_the_game_to_the_players(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    mines, _ = await open_game(sessionmaker, kind="mines", prizes=((1, 1), (0, 1)))
    async with sessionmaker() as session:
        game = await Uow(session).games.game(mines)
        assert game is not None
        game.enabled = False  # turned off in the bot once: the switch turns it on again
        await session.commit()
    body = {"game_id": mines, "tier_id": None, "request_id": "sapper-0001", "deck": True}
    assert "mines" in await _kinds(web, ADMIN) and "mines" not in await _kinds(web, PLAYER)
    closed = await web.post("/api/play", headers=auth(), json=body)
    assert closed.status == 400 and "недоступна" in (await closed.json())["message"]
    assert (await _switch(web, PLAYER, True))[0] == 403
    status, settings = await _switch(web, ADMIN, True)
    assert (status, settings["sapper_enabled"]) == (200, True)
    assert "mines" in await _kinds(web, PLAYER)
    played = await web.post("/api/play", headers=auth(), json=body)
    assert played.status == 200 and "reveal" in (await played.json())["params"]
    assert (await _switch(web, ADMIN, False))[1]["sapper_enabled"] is False
    assert "mines" not in await _kinds(web, PLAYER) and "mines" in await _kinds(web, ADMIN)


async def test_the_game_stays_closed_with_the_whole_game(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker, kind="mines", prizes=((1, 1), (0, 1)))
    assert (await _switch(web, ADMIN, True))[0] == 200  # «Игра для всех» is still off
    assert "mines" not in await _kinds(web, PLAYER)


async def test_a_play_answers_with_the_order_and_comes_back_on_entry(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    mines, _ = await open_game(sessionmaker, kind="mines", prizes=((2, 1), (0, 0)))
    async with sessionmaker() as session:
        await sapper_on(Uow(session))
        await session.commit()
    body = {"game_id": mines, "tier_id": None, "request_id": "sapper-0002", "deck": True}
    played = await (await web.post("/api/play", headers=auth(), json=body)).json()
    assert played["params"] == {"reveal": [0, 0, 0], "bomb": False}
    check(played, "Play")
    assert (played["sector"], played["videos"], played["held"]) == (0, 2, True)
    again = await (await web.post("/api/play", headers=auth(), json=body)).json()
    assert again == played
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert (last["play_id"], last["params"]) == (played["play_id"], played["params"])
    state = await (await web.get("/api/state", headers=auth())).json()
    assert not any(g["free_available"] for g in state["games"])  # the wheel's try is spent too
