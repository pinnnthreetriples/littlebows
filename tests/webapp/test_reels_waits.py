"""A prize of «Барабаны» the player left with no answer meets him when he comes back: the server
remembers it, not the page (owner 2026-12-23)."""

from datetime import timedelta
from random import Random

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.sale import SaleChest
from shop_bot.services.games.reels import spin as spin_module
from shop_bot.webapp import api_reels
from tests.reels_setup import prize
from tests.webapp.conftest import ADMIN, PLAYER, auth
from tests.webapp.reels_helpers import shop, spin


@pytest.fixture(autouse=True)
def _seeded(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(spin_module, "_RNG", Random(5))  # noqa: S311 - repeatable draws
    monkeypatch.setattr(api_reels, "SPIN_PAUSE", 0.0)


async def _waits(web: TestClient, user_id: int = PLAYER) -> list[dict]:
    resp = await web.get("/api/reels", headers=auth(user_id))
    assert resp.status == 200
    return (await resp.json())["waits"]


async def _later(maker: async_sessionmaker, play_id: int, minutes: int) -> None:
    """`minutes` pass since the spin."""
    async with maker() as session:
        play, sale = await session.get(GamePlay, play_id), await session.get(SaleChest, play_id)
        assert play is not None
        play.created_at -= timedelta(minutes=minutes)
        if play.held_at is not None:
            play.held_at -= timedelta(minutes=minutes)
        if sale is not None:
            sale.created_at -= timedelta(minutes=minutes)
        await session.commit()


@pytest.mark.parametrize(("kind", "amount", "lasts"), [("videos", 2, 14), ("discount", 30, 29)])
async def test_an_unanswered_prize_waits_for_the_way_back(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    new_game_on: None,
    kind: str,
    amount: int,
    lasts: int,
) -> None:
    await shop(sessionmaker, prize(kind, amount))
    body = (await spin(web, "reel-0001"))[1]
    assert await _waits(web) == [body]
    assert await _waits(web, ADMIN) == []  # another person's prize is not his
    await _later(sessionmaker, body["play_id"], lasts)
    (kept,) = await _waits(web)
    assert (kept["play_id"], kept["tries"]) == (body["play_id"], body["tries"])  # no new try
    await _later(sessionmaker, body["play_id"], 2)
    assert await _waits(web) == []


async def test_all_the_prizes_of_a_run_wait_and_an_answered_one_does_not(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    await shop(sessionmaker, prize("videos", 1))
    first, second = [(await spin(web, f"reel-000{n}"))[1]["play_id"] for n in (1, 2)]
    assert [body["play_id"] for body in await _waits(web)] == [first, second]
    sent = {"play_id": first, "sell": [], "burn": []}
    assert (await web.post("/api/play/choose", headers=auth(), json=sent)).status == 200
    assert [body["play_id"] for body in await _waits(web)] == [second]


async def test_closed_chests_do_not_come_back(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    await shop(sessionmaker, prize("discount", 30))
    play_id = (await spin(web, "reel-0001"))[1]["play_id"]
    sent = {"play_id": play_id, "action": "skip"}
    assert (await web.post("/api/play/sale", headers=auth(), json=sent)).status == 200
    assert await _waits(web) == []


@pytest.mark.parametrize(("kind", "amount"), [("stars", 5), ("tries", 2), ("coupon", 30)])
async def test_what_is_the_players_already_does_not_wait(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    new_game_on: None,
    kind: str,
    amount: int,
) -> None:
    await shop(sessionmaker, prize(kind, amount))
    assert (await spin(web, "reel-0001"))[0] == 200
    assert await _waits(web) == []
