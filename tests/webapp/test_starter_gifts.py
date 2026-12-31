import asyncio

import pytest

from shop_bot.repos.uow import Uow
from shop_bot.webapp.keys import TASKS
from tests.unit.starter_fakes import STARTER, buy, setup
from tests.webapp.conftest import PLAYER, auth, open_game

pytestmark = pytest.mark.usefixtures("new_game_on", "fixed_starter_draw")


async def test_miniapp_can_award_starter_only_stock_and_does_not_expose_channel_settings(
    web, sessionmaker
):
    game_id, tier_id = await open_game(sessionmaker, prizes=((2, 1), (5, 0)), tries=2, links=0)
    await setup(sessionmaker, ordinary=0)
    body = await (await web.get("/api/state", headers=auth())).json()
    tier = next(g for g in body["games"] if g["id"] == game_id)["tiers"][0]
    assert [p["videos"] for p in tier["prizes"]] == [2, 5]
    response = await web.post(
        "/api/play",
        headers=auth(),
        json={
            "game_id": game_id,
            "tier_id": tier_id,
            "request_id": "starter-first",
        },
    )
    assert response.status == 200
    prize = await response.json()
    assert prize["prize_id"] == tier["prizes"][0]["id"]
    assert prize["videos"] == 2
    assert not any("channel" in key or "starter" in key for key in prize)
    async with sessionmaker() as session:
        order = await Uow(session).orders.get(prize["order_id"])
        assert order.content.splitlines() == STARTER[:2]
    state = await (await web.get("/api/state", headers=auth())).json()
    tier = next(g for g in state["games"] if g["id"] == game_id)["tiers"][0]
    assert [p["videos"] for p in tier["prizes"]] == [2]
    await asyncio.gather(*web.app[TASKS])  # the prize goes out before the purchase below
    assert await buy(sessionmaker, user_id=PLAYER, count=3) == STARTER[2:5]
    state = await (await web.get("/api/state", headers=auth())).json()
    assert next(g for g in state["games"] if g["id"] == game_id)["tiers"] == []
    replay = await (
        await web.post(
            "/api/play",
            headers=auth(),
            json={
                "game_id": game_id,
                "tier_id": tier_id,
                "request_id": "starter-first",
            },
        )
    ).json()
    assert (replay["play_id"], replay["order_id"], replay["prize_id"]) == (
        prize["play_id"],
        prize["order_id"],
        prize["prize_id"],
    )
    await asyncio.gather(*web.app[TASKS])
