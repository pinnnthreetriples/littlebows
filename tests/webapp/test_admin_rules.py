"""The rules of the editor that protect the games, and the try price and the reminder. Every game
draws from one prize pool, so the rules count that pool whichever game is on."""

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from tests.limits_off import scenarios_off
from tests.webapp.conftest import ADMIN, PLAYER, auth


async def _editor(web: TestClient) -> dict:
    resp = await web.get("/api/admin/editor", headers=auth(ADMIN))
    return await resp.json()


async def _games(web: TestClient) -> dict[str, dict]:
    return {g["kind"]: g for g in (await _editor(web))["games"]}


async def _send(
    web: TestClient, method: str, path: str, body: dict | None, status: int = 200
) -> dict:
    resp = await web.request(method, path, json=body, headers=auth(ADMIN))
    assert resp.status == status, await resp.text()
    return await resp.json()


async def _no_scenarios(maker: async_sessionmaker) -> None:
    async with maker() as session:
        uow = Uow(session)
        await scenarios_off(uow)
        await uow.commit()


async def _shrink(web: TestClient, maker: async_sessionmaker, keep: int) -> dict:
    """Deletes sectors of the pool until `keep` are left: the first one (the empty prize, which an
    enabled game keeps) and the last ones (they hold the most videos). The try prizes the newbies'
    scenarios play go first, with the scenarios off."""
    await _no_scenarios(maker)
    pool = (await _editor(web))["pool"]
    for prize in [p for p in pool["prizes"] if p["tries"]]:
        pool = (await _send(web, "DELETE", f"/api/admin/prizes/{prize['id']}", None))["pool"]
    for prize in pool["prizes"][1 : len(pool["prizes"]) - keep + 1]:
        pool = (await _send(web, "DELETE", f"/api/admin/prizes/{prize['id']}", None))["pool"]
    assert len(pool["prizes"]) == keep
    return pool


async def test_the_pool_keeps_two_sectors_even_with_the_wheel_off(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    pool = await _shrink(web, sessionmaker, 2)
    wheel = (await _games(web))["wheel"]
    await _send(web, "PATCH", f"/api/admin/games/{wheel['id']}", {"enabled": False})
    for prize in pool["prizes"]:
        error = await _send(web, "DELETE", f"/api/admin/prizes/{prize['id']}", None, 400)
        assert "не меньше 2 призов" in error["message"]
    assert len((await _editor(web))["pool"]["prizes"]) == 2


async def test_an_enabled_game_keeps_a_prize_with_videos_and_an_empty_one(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """Only the mines are on: the pool still keeps its video and its «Пусто»."""
    games = await _games(web)
    for kind in ("wheel", "dice"):
        await _send(web, "PATCH", f"/api/admin/games/{games[kind]['id']}", {"enabled": False})
    pool = await _shrink(web, sessionmaker, 3)  # «Пусто», 5 videos and 10 videos
    first, middle, second = pool["prizes"]
    await _send(web, "PATCH", f"/api/admin/prizes/{middle['id']}", {"discount": 25})
    for method, path, body, message in (
        ("PATCH", f"/api/admin/prizes/{second['id']}", {"videos": 0}, "приз с видео"),
        ("PATCH", f"/api/admin/prizes/{second['id']}", {"discount": 25}, "приз с видео"),
        ("DELETE", f"/api/admin/prizes/{second['id']}", None, "приз с видео"),
        ("PATCH", f"/api/admin/prizes/{first['id']}", {"videos": 1}, "пустой приз"),
        ("PATCH", f"/api/admin/prizes/{first['id']}", {"tries": 1}, "пустой приз"),
        ("DELETE", f"/api/admin/prizes/{first['id']}", None, "пустой приз"),
    ):
        error = await _send(web, method, path, body, 400)
        assert f"должен остаться {message}" in error["message"]
    kept = (await _editor(web))["pool"]["prizes"]
    assert [(p["id"], p["videos"], p["discount"]) for p in kept] == [
        (first["id"], 0, 0),
        (middle["id"], 0, 25),
        (second["id"], second["videos"], 0),
    ]


async def test_a_game_goes_off_and_on_but_only_with_a_prize_to_win(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _no_scenarios(sessionmaker)  # they would keep the try prizes deleted below
    games = await _games(web)
    for game in games.values():
        off = await _send(web, "PATCH", f"/api/admin/games/{game['id']}", {"enabled": False})
        assert off["game"]["enabled"] is False
    for user, seen in ((PLAYER, []), (ADMIN, ["mines"])):  # admins always have «Сапёр»
        state = await (await web.get("/api/state", headers=auth(user))).json()
        assert [g["kind"] for g in state["games"]] == seen
    prizes = (await _editor(web))["pool"]["prizes"]
    for prize in prizes[2:]:  # with every game off, nothing has to stay but two sectors
        await _send(web, "DELETE", f"/api/admin/prizes/{prize['id']}", None)
    empty, video = prizes[:2]
    await _send(web, "PATCH", f"/api/admin/prizes/{video['id']}", {"videos": 0})
    path = f"/api/admin/games/{games['mines']['id']}"
    error = await _send(web, "PATCH", path, {"enabled": True}, 400)
    assert "добавьте хотя бы один приз с видео" in error["message"]
    assert (await _games(web))["mines"]["enabled"] is False
    for prize in (empty, video):
        await _send(web, "PATCH", f"/api/admin/prizes/{prize['id']}", {"videos": 3})
    error = await _send(web, "PATCH", path, {"enabled": True}, 400)
    assert "добавьте пустой приз" in error["message"]  # both prizes give videos now
    await _send(web, "POST", "/api/admin/prizes", {"videos": 0, "weight": 50})
    assert (await _send(web, "PATCH", path, {"enabled": True}))["game"]["enabled"] is True
    assert "Некорректный" in (await _send(web, "PATCH", path, {"enabled": "yes"}, 400))["message"]


async def test_the_price_of_a_try_and_the_reminder_are_set(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await _send(web, "PATCH", "/api/admin/settings", {"price_stars": 40, "price_cents": 150})
    body.pop("jackpot")  # its own numbers: tests/webapp/test_jackpot.py
    assert body == {
        "tries": {"price_stars": 40, "price_cents": 150},
        "reminder_enabled": True,
        "reminder_hour": 11,
        "streak_enabled": True,
        "sapper_enabled": False,
        "limits": {"week_video_cap": 1, "day_bonus_cap": 3, "week_video_budget": 20},
    }
    body = await _send(web, "PATCH", "/api/admin/settings", {"reminder_enabled": False})
    assert body["reminder_enabled"] is False and body["tries"]["price_stars"] == 40
    async with sessionmaker() as session:
        settings = Uow(session).settings
        assert await settings.get("game_try_price_stars") == "40"
        assert await settings.get("game_try_price_cents") == "150"
        assert await settings.get("luck_reminder_enabled") == "0"
    state = await (await web.get("/api/state", headers=auth(ADMIN))).json()
    assert state["tries"]["price_stars"] == 40 and state["reminder"]["enabled"] is False


@pytest.mark.parametrize(
    "body",
    [
        {"price_stars": 0},
        {"price_stars": 100_001},
        {"price_stars": 2.5},
        {"price_cents": 0},
        {"price_cents": -5},
        {"price_cents": "50"},
        {"price_stars": 10, "price_cents": 0},  # nothing is saved when one of them is wrong
        {"reminder_enabled": "no"},
        {"discount": 5},
        {},
    ],
)
async def test_bad_prices_are_refused_and_change_nothing(web: TestClient, body: dict) -> None:
    error = await _send(web, "PATCH", "/api/admin/settings", body, 400)
    assert error["error"] == "notice" and error["message"]
    resp = await web.get("/api/admin/editor", headers=auth(ADMIN))
    after = await resp.json()
    assert after["tries"] == {"price_stars": 25, "price_cents": 50}
    assert after["reminder_enabled"] is True
