"""The owner's editor of the games (/api/admin/*): who may use it, what it validates, and that every
change reaches the database, the wheel the players see and the translations."""

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services import translate
from tests.video_stock import stock
from tests.webapp.conftest import ADMIN, LINKS, PLAYER, auth, init_data

WHEEL = (0, 1, 1, 2, 2, 3, 5, 10, 0, 0)  # the last two give 1 and 3 tries (TRY_PRIZES)


async def _editor(web: TestClient) -> dict:
    resp = await web.get("/api/admin/editor", headers=auth(ADMIN))
    assert resp.status == 200
    return await resp.json()


async def _fill_archive(maker: async_sessionmaker, links: int = len(LINKS)) -> None:
    async with maker() as session:
        uow = Uow(session)
        await stock(uow, LINKS[:links])
        await uow.commit()


async def _pool(web: TestClient) -> dict:
    return (await _editor(web))["pool"]  # the prizes of every game


async def _send(
    web: TestClient, method: str, path: str, body: dict | None = None, status: int = 200
):
    resp = await web.request(method, path, json=body, headers=auth(ADMIN))
    assert resp.status == status, await resp.text()
    return await resp.json()


async def _error(web: TestClient, method: str, path: str, body: dict | None = None) -> str:
    return (await _send(web, method, path, body, 400))["message"]


def _routes(web: TestClient) -> list[tuple[str, str]]:
    found = []
    for route in web.app.router.routes():
        path = route.resource.canonical if route.resource else ""
        if path.startswith("/api/admin/") and route.method != "HEAD":
            for name in ("{game_id}", "{prize_id}", "{scenario_id}", "{link_id}"):
                path = path.replace(name, "1")
            found.append((route.method, path))
    return found


async def test_every_admin_endpoint_refuses_a_player_and_a_forged_login(web: TestClient) -> None:
    routes = _routes(web)
    # the 8 editor endpoints (the payout by two numbers among them), the 2 of the room's wheel,
    # the 2 of the whole set, the 4 of the scenarios, the 5 of the video
    # previews, the address of its code (owner_js), the owner's practice, the «ДЕНЬГИ» report,
    # the 5 of «БАРАБАНЫ» and the 7 of the deleter account
    assert len(routes) == 36
    for method, path in routes:
        player = await web.request(method, path, json={}, headers=auth(PLAYER))
        assert player.status == 403 and (await player.json())["error"] == "forbidden"
        for headers in ({}, {"Authorization": "tma garbage"}, {"Authorization": "Bearer x"}):
            assert (await web.request(method, path, json={}, headers=headers)).status == 401
        forged = {"Authorization": "tma " + init_data(ADMIN, token="2:other")}  # noqa: S106 - fake
        assert (await web.request(method, path, json={}, headers=forged)).status == 401


async def test_the_state_tells_only_admins_about_the_editor(web: TestClient) -> None:
    for user, admin in ((ADMIN, True), (PLAYER, False)):
        resp = await web.get("/api/state", headers=auth(user))
        assert (await resp.json())["admin"] is admin


async def test_the_editor_lists_every_game_and_the_one_pool_with_its_chances(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _fill_archive(sessionmaker)
    body = await _editor(web)
    assert [g["kind"] for g in body["games"]] == ["wheel", "mines"]
    assert set(body["games"][0]) == {"id", "kind", "title", "enabled", "week_plays", "week_videos"}
    wheel = body["pool"]  # every game's prizes
    assert [p["videos"] for p in wheel["prizes"]] == list(WHEEL)
    assert wheel["min_sectors"] == 2  # the wheel's least, for every game
    first = wheel["prizes"][0]
    assert (first["videos"], first["weight"], first["title"], first["name"]) == (
        0,
        50,
        None,
        "Пусто",
    )
    assert first["chance"] == 50 / 102 and first["rarity"] == 0 and first["active"] is True
    assert wheel["stock"] == len(LINKS)
    assert round(wheel["average"], 2) == 0.81  # 83 videos over the weight of 102
    assert (wheel["tries_per_play"], wheel["endless"]) == (4 / 102, False)
    # the two try prizes chain: the same figure the bot's card shows
    assert round(wheel["per_free_try"], 2) == 0.85
    assert body["tries"] == {"price_stars": 25, "price_cents": 50}
    assert body["reminder_enabled"] is True


async def test_a_sector_is_added_edited_moved_and_deleted(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _fill_archive(sessionmaker)
    added = (await _send(web, "POST", "/api/admin/prizes", {"videos": 4, "weight": 10}))["pool"]
    new = added["prizes"][-1]
    assert (new["videos"], new["weight"], new["name"]) == (4, 10, "4 видео")
    assert round(new["chance"], 3) == round(10 / 112, 3)
    edited = (
        await _send(web, "PATCH", f"/api/admin/prizes/{new['id']}", {"videos": 7, "weight": 90})
    )["pool"]
    assert [(p["videos"], p["weight"]) for p in edited["prizes"]][-1] == (7, 90)
    moved = (await _send(web, "POST", f"/api/admin/prizes/{new['id']}/move", {"direction": "up"}))[
        "pool"
    ]
    assert [(p["videos"], p["tries"]) for p in moved["prizes"]][-2:] == [
        (7, 0),
        (0, 3),
    ]  # swapped with the 3-tries sector
    assert (
        moved["prizes"][-2]["id"] != new["id"]
    )  # a sector is a place: its neighbours swap contents
    gone = (await _send(web, "DELETE", f"/api/admin/prizes/{moved['prizes'][-2]['id']}"))["pool"]
    assert [p["videos"] for p in gone["prizes"]] == list(WHEEL)
    assert (await _pool(web))["prizes"] == gone["prizes"]  # kept, not only answered


async def test_chances_count_only_the_sectors_the_archive_can_pay_out(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """The players' wheel hides a sector that gives more videos than the archive has, and its
    chances are drawn among the rest: the editor shows the same numbers."""
    await _fill_archive(sessionmaker, links=2)
    wheel = await _pool(web)
    assert wheel["stock"] == 2
    hidden = [p for p in wheel["prizes"] if not p["active"]]
    assert {p["videos"] for p in hidden} == {3, 5, 10}
    assert all(p["chance"] == 0 for p in hidden)
    shown = [p for p in wheel["prizes"] if p["active"]]
    assert round(sum(p["chance"] for p in shown), 9) == 1
    state = await (await web.get("/api/state", headers=auth(PLAYER))).json()
    players = next(g for g in state["games"] if g["kind"] == "wheel")["tiers"][0]["prizes"]
    assert [(p["id"], round(p["chance"], 9)) for p in players] == [
        (p["id"], round(p["chance"], 9)) for p in shown
    ]


async def test_the_edge_sectors_do_not_move_out_of_the_list(web: TestClient) -> None:
    game = await _pool(web)
    top, bottom = game["prizes"][0], game["prizes"][-1]
    for prize, way in ((top, "up"), (bottom, "down")):
        after = (
            await _send(web, "POST", f"/api/admin/prizes/{prize['id']}/move", {"direction": way})
        )["pool"]
        assert [p["videos"] for p in after["prizes"]] == list(WHEEL)


async def test_the_players_wheel_follows_an_edit(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await stock(uow, LINKS)
        await uow.commit()
    game = await _pool(web)
    big = game["prizes"][-1]
    await _send(web, "PATCH", f"/api/admin/prizes/{big['id']}", {"title": "Джекпот", "weight": 100})
    state = await (await web.get("/api/state", headers=auth(PLAYER))).json()
    prizes = next(g for g in state["games"] if g["kind"] == "wheel")["tiers"][0]["prizes"]
    assert prizes[-1]["name"] == "Джекпот" and prizes[-1]["id"] == big["id"]


async def test_a_new_name_is_translated_by_itself_and_can_be_taken_back(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    at = WHEEL.index(10)
    prize = (await _pool(web))["prizes"][at]
    path = f"/api/admin/prizes/{prize['id']}"
    answer = (await _send(web, "PATCH", path, {"title": "  Джекпот "}))["pool"]
    assert answer["prizes"][at]["title"] == "Джекпот"
    await translate.drain()
    async with sessionmaker() as session:
        saved = await Uow(session).games.prize(prize["id"])
    assert saved is not None and saved.titles["de"] == "de: Джекпот" and len(saved.titles) == 11
    await _send(web, "PATCH", path, {"weight": 3})  # another field leaves the name alone
    await translate.drain()
    async with sessionmaker() as session:
        saved = await Uow(session).games.prize(prize["id"])
    assert saved is not None and saved.titles["de"] == "de: Джекпот"
    answer = (await _send(web, "PATCH", path, {"title": ""}))["pool"]
    assert answer["prizes"][at]["title"] is None and answer["prizes"][at]["name"] == "10 видео"
    async with sessionmaker() as session:
        saved = await Uow(session).games.prize(prize["id"])
    assert saved is not None and saved.titles == {}


async def test_a_new_sector_with_a_name_is_translated(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    made = (
        await _send(
            web,
            "POST",
            "/api/admin/prizes",
            {"videos": 1, "weight": 5, "title": "Бонус"},
        )
    )["pool"]
    await translate.drain()
    async with sessionmaker() as session:
        saved = await Uow(session).games.prize(made["prizes"][-1]["id"])
    assert saved is not None and saved.titles["fr"] == "fr: Бонус"


@pytest.mark.parametrize(
    ("body", "text"),
    [
        ({"videos": 101}, "Видео: целое число от 0 до 100"),
        ({"videos": -1}, "Видео: целое число от 0 до 100"),
        ({"videos": 1.5}, "Видео: целое число"),
        ({"videos": True}, "Видео: целое число"),
        ({"weight": 0}, "Вес: целое число от 1 до 100"),
        ({"weight": 101}, "Вес: целое число от 1 до 100"),
        ({"weight": "5"}, "Вес: целое число"),
        ({"title": "я" * 41}, "не длиннее 40"),
        ({"title": 5}, "не длиннее 40"),
        ({"colour": "red"}, "Некорректный запрос"),
        ({}, "Некорректный запрос"),
    ],
)
async def test_a_bad_edit_is_refused_with_a_clear_message(
    web: TestClient, body: dict, text: str
) -> None:
    prize = (await _pool(web))["prizes"][1]
    assert text in await _error(web, "PATCH", f"/api/admin/prizes/{prize['id']}", body)
    assert (await _pool(web))["prizes"][1] == prize


async def test_a_bad_new_sector_and_unknown_things_are_refused(web: TestClient) -> None:
    game = await _pool(web)
    path = "/api/admin/prizes"
    assert "Некорректный запрос" in await _error(web, "POST", path, {"videos": 1})
    assert "Вес" in await _error(web, "POST", path, {"videos": 1, "weight": 0})
    assert "Игра не найдена" in await _error(
        web, "PATCH", "/api/admin/games/999", {"enabled": True}
    )
    assert "Приз не найден" in await _error(web, "PATCH", "/api/admin/prizes/999", {"weight": 1})
    assert "Некорректный запрос" in await _error(web, "PATCH", "/api/admin/prizes/x", {"weight": 1})
    prize = game["prizes"][0]
    assert "Некорректный запрос" in await _error(
        web, "POST", f"/api/admin/prizes/{prize['id']}/move", {"direction": "left"}
    )
    resp = await web.post(path, data="not json", headers=auth(ADMIN))
    assert resp.status == 400
    assert len((await _pool(web))["prizes"]) == len(WHEEL)
