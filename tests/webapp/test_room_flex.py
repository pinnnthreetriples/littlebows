"""The secret room's wheel has 4 to 12 sectors the owner sets (/api/admin/room): growing adds rows,
shrinking removes them, a refusal writes nothing, and the state and the spin follow the table."""

from typing import Any

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.room import RoomSector
from shop_bot.services.games import room
from tests.webapp.conftest import ADMIN, PLAYER, auth, open_game
from tests.webapp.deck_helpers import give

pytestmark = pytest.mark.usefixtures("new_game_on")

PATH = "/api/admin/room"
COUNT_TEXT = "У колеса комнаты от 4 до 12 секторов."


class Last:
    """A wheel that stops on its last sector and records the weights it was given."""

    def __init__(self) -> None:
        self.weights: list[int] = []

    def choices(self, population: list, weights: list[int]) -> list[Any]:
        self.weights = weights
        return [population[-1]]


def _body(count: int, stars: int = 3) -> dict[str, Any]:
    return {
        "sectors": [{"stars": stars * n, "weight": n} for n in range(1, count + 1)],
        "spin_price": 25,
        "packs": [50, 100],
    }


async def _put(web: TestClient, body: dict, user: int = ADMIN):
    return await web.put(PATH, json=body, headers=auth(user))


async def _rows(maker: async_sessionmaker) -> list[tuple[int, int, int]]:
    async with maker() as session:
        found = await session.execute(
            select(RoomSector.id, RoomSector.stars, RoomSector.weight).order_by(RoomSector.id)
        )
        return [(a, b, c) for a, b, c in found]


@pytest.mark.parametrize("count", [4, 5, 8, 11, 12])
async def test_any_count_from_four_to_twelve_is_saved_as_it_is(
    web: TestClient, sessionmaker: async_sessionmaker, count: int
) -> None:
    resp = await _put(web, _body(count))
    saved = await resp.json()
    assert resp.status == 200
    assert [(s["id"], s["stars"], s["weight"]) for s in saved["sectors"]] == [
        (n, 3 * n, n) for n in range(1, count + 1)
    ]
    assert round(sum(s["chance"] for s in saved["sectors"])) == 100
    assert (saved["limits"]["sectors_min"], saved["limits"]["sectors_max"]) == (4, 12)
    assert await _rows(sessionmaker) == [(n, 3 * n, n) for n in range(1, count + 1)]
    assert await (await web.get(PATH, headers=auth(ADMIN))).json() == saved
    state = await (await web.get("/api/state", headers=auth())).json()
    assert state["room"]["prizes"] == [{"id": n, "stars": 3 * n} for n in range(1, count + 1)]


@pytest.mark.parametrize("count", [0, 1, 3, 13, 20])
async def test_a_wrong_count_is_refused_with_its_text_and_writes_nothing(
    web: TestClient, sessionmaker: async_sessionmaker, count: int
) -> None:
    before = await _rows(sessionmaker)
    resp = await _put(web, _body(count))
    answer = await resp.json()
    assert resp.status == 400 and answer["message"] == COUNT_TEXT
    assert await _rows(sessionmaker) == before
    wrong_price = {**_body(12), "spin_price": 0}  # a good count with another fault: no write too
    assert (await _put(web, wrong_price)).status == 400
    assert await _rows(sessionmaker) == before


async def test_shrinking_removes_the_rows_past_the_new_end_and_growing_adds_them(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    assert (await _put(web, _body(4))).status == 200
    assert await _rows(sessionmaker) == [(n, 3 * n, n) for n in range(1, 5)]
    assert (await _put(web, _body(12, stars=1))).status == 200
    assert await _rows(sessionmaker) == [(n, n, n) for n in range(1, 13)]
    assert (await _put(web, _body(6, stars=2))).status == 200
    assert await _rows(sessionmaker) == [(n, 2 * n, n) for n in range(1, 7)]
    async with sessionmaker() as session:
        assert await session.scalar(select(func.count()).select_from(RoomSector)) == 6


async def test_a_spin_draws_among_all_the_rows_and_old_spins_keep_what_they_paid(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await open_game(sessionmaker, prizes=((0, 3), (1, 1)))
    await give(sessionmaker, keys=3)
    old = await (
        await web.post("/api/room/spin", headers=auth(), json={"request_id": "spin-req-0001"})
    ).json()  # the shipped wheel: a real draw, the sector's place is 1..8
    assert 1 <= old["prize_id"] <= 8
    assert (await _put(web, _body(12))).status == 200
    wheel = Last()
    monkeypatch.setattr(room, "_RNG", wheel)
    new = await (
        await web.post("/api/room/spin", headers=auth(), json={"request_id": "spin-req-0002"})
    ).json()
    assert wheel.weights == list(range(1, 13))
    assert (new["prize_id"], new["index"], new["stars"]) == (12, 11, 36)
    assert (await _put(web, _body(4))).status == 200  # the last sector is gone now
    shrunk = Last()
    monkeypatch.setattr(room, "_RNG", shrunk)
    third = await (
        await web.post("/api/room/spin", headers=auth(), json={"request_id": "spin-req-0003"})
    ).json()
    assert shrunk.weights == [1, 2, 3, 4] and (third["index"], third["stars"]) == (3, 12)
    replay = await (
        await web.post("/api/room/spin", headers=auth(), json={"request_id": "spin-req-0002"})
    ).json()
    # what that spin paid stays; its sector is gone, so the page is told the last one
    assert (replay["prize_id"], replay["stars"], replay["index"]) == (12, 36, 3)


async def test_only_the_owner_saves_and_only_a_signed_in_user_reads(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    before = await _rows(sessionmaker)
    for count in (4, 12):
        resp = await _put(web, _body(count), PLAYER)
        assert resp.status == 403 and (await resp.json())["error"] == "forbidden"
        assert (await web.put(PATH, json=_body(count))).status == 401
    assert (await web.get(PATH)).status == 401
    assert (await web.get(PATH, headers=auth(PLAYER))).status == 403
    assert await _rows(sessionmaker) == before
