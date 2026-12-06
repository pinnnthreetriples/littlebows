"""The newbies' scenarios in the Mini App's editor: /api/admin/scenarios* (the rules are
services/games/scenario_rules.py, tested in tests/unit/test_scenario_rules.py)."""

from datetime import datetime

from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.scenarios import NewbieRun
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from tests.webapp.conftest import ADMIN, PLAYER, auth

URL = "/api/admin/scenarios"


async def _list(web: TestClient) -> list[dict]:
    resp = await web.get("/api/admin/editor", headers=auth(ADMIN))
    return (await resp.json())["scenarios"]


async def test_the_editor_shows_the_scenarios(web: TestClient) -> None:
    found = await _list(web)
    assert [(s["title"], s["enabled"], s["locked"]) for s in found] == [
        ("Сценарий А", True, False),
        ("Сценарий Б", True, False),
        ("Сценарий В", False, False),
    ]
    assert found[0]["steps"] == ["try1", "try3", "empty", "empty", "video"]
    assert (found[0]["started"], found[0]["finished"]) == (0, 0)


async def test_create_edit_copy_switch_delete(web: TestClient) -> None:
    resp = await web.post(URL, json={"title": "Г", "steps": ["try1", "video"]}, headers=auth(ADMIN))
    made = (await resp.json())["scenarios"][-1]
    assert resp.status == 200 and (made["title"], made["enabled"]) == ("Г", False)
    one = f"{URL}/{made['id']}"
    resp = await web.patch(one, json={"steps": ["empty", "video"]}, headers=auth(ADMIN))
    assert resp.status == 400
    assert (await resp.json())["message"] == "На шаге 2 у игрока не останется попыток."
    resp = await web.patch(
        one, json={"title": "Г2", "steps": ["try3", "video"]}, headers=auth(ADMIN)
    )
    assert (await resp.json())["scenarios"][-1]["steps"] == ["try3", "video"]
    resp = await web.patch(one, json={"enabled": True}, headers=auth(ADMIN))
    assert (await resp.json())["scenarios"][-1]["enabled"] is True
    resp = await web.post(f"{one}/copy", headers=auth(ADMIN))
    assert (await resp.json())["scenarios"][-1]["title"] == "Г2 (копия)"
    resp = await web.delete(one, headers=auth(ADMIN))
    assert [s["title"] for s in (await resp.json())["scenarios"]][-1] == "Г2 (копия)"


async def test_bad_requests_are_refused(web: TestClient) -> None:
    for body in ({"steps": "video"}, {"title": "", "steps": ["try1", "video"]}, {"x": 1}):
        resp = await web.post(URL, json=body, headers=auth(ADMIN))
        assert resp.status == 400
    resp = await web.patch(f"{URL}/1", json={"enabled": "yes"}, headers=auth(ADMIN))
    assert resp.status == 400
    resp = await web.patch(f"{URL}/1", json={"enabled": True, "title": "x"}, headers=auth(ADMIN))
    assert resp.status == 400
    for bad in ("99999999999999999999999", "²"):
        resp = await web.delete(f"{URL}/{bad}", headers=auth(ADMIN))
        assert resp.status == 400
    resp = await web.delete(f"{URL}/999", headers=auth(ADMIN))
    assert resp.status == 400 and (await resp.json())["message"] == "Сценарий не найден."


async def test_a_played_scenario_is_locked(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    now = datetime(2026, 11, 6)
    async with sessionmaker() as session:
        uow = Uow(session)
        first = (await uow.scenarios.scenarios())[0]
        uow.add(User(id=55, first_name="n"))
        uow.add(NewbieRun(user_id=55, scenario_id=first.id, started_at=now, last_play_at=now))
        await uow.commit()
    found = (await _list(web))[0]
    assert (found["started"], found["finished"], found["locked"]) == (1, 0, True)
    resp = await web.patch(f"{URL}/{first.id}", json={"title": "x"}, headers=auth(ADMIN))
    assert resp.status == 400 and "только копировать" in (await resp.json())["message"]
    resp = await web.delete(f"{URL}/{first.id}", headers=auth(ADMIN))
    assert resp.status == 400
    resp = await web.patch(f"{URL}/{first.id}", json={"enabled": False}, headers=auth(ADMIN))
    assert resp.status == 200


async def test_players_are_refused(web: TestClient) -> None:
    calls = [
        web.post(URL, json={"title": "Г", "steps": ["try1", "video"]}, headers=auth(PLAYER)),
        web.patch(f"{URL}/1", json={"enabled": False}, headers=auth(PLAYER)),
        web.post(f"{URL}/1/copy", headers=auth(PLAYER)),
        web.delete(f"{URL}/1", headers=auth(PLAYER)),
    ]
    for call in calls:
        assert (await call).status == 403
    assert len(await _list(web)) == 3
