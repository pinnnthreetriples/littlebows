"""The owner's editor moves what a try of «Барабаны» is worth too: the room's wheel, a set of the
economy and the price of a try are refused by its limits (services/games/reels/terms.py)."""

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from tests.unit.test_reels_guard import _shop, _state
from tests.webapp.conftest import ADMIN, auth, open_game

DEAR = [{"stars": 32, "weight": 1}] * 4  # a free try would give 6.4 stars of 25


@pytest.fixture(autouse=True)
async def reels(sessionmaker: async_sessionmaker) -> None:
    """The wheel's bought plays win nothing: only the reels have something against a dear room."""
    await open_game(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await _shop(uow)
        for prize in await uow.games.prizes((await uow.games.main_tier()).id):
            prize.paid_weight = 0 if prize.videos_count else 1
        await uow.commit()


async def _refused(web: TestClient, maker: async_sessionmaker, method: str, path: str, body: dict):
    async with maker() as session:
        before = await _state(Uow(session))
    resp = await web.request(method, path, headers=auth(ADMIN), json=body)
    message = (await resp.json())["message"]
    async with maker() as session:
        assert await _state(Uow(session)) == before
    return resp.status, message


async def test_a_dear_room_is_refused(web: TestClient, sessionmaker: async_sessionmaker) -> None:
    status, said = await _refused(web, sessionmaker, "PUT", "/api/admin/room", {"sectors": DEAR})
    assert status == 400 and "бесплатная попытка" in said and "25%" in said


async def test_a_set_with_a_dear_room_is_refused(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    now = (await (await web.get("/api/admin/set", headers=auth(ADMIN))).json())["set"]
    status, said = await _refused(
        web, sessionmaker, "PUT", "/api/admin/set", now | {"sectors": DEAR}
    )
    assert status == 400 and "бесплатная попытка" in said


async def test_a_cheap_try_is_refused(web: TestClient, sessionmaker: async_sessionmaker) -> None:
    status, said = await _refused(
        web, sessionmaker, "PATCH", "/api/admin/settings", {"price_stars": 3}
    )
    assert status == 400 and "бесплатная попытка" in said
