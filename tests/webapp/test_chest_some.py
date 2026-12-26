"""«some» of a won video's chests: one to three of them for one payment and in one order, the first
for free, also after the free one (services/games/chests.py, chest_rest.py)."""

import asyncio

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.webapp.keys import TASKS
from tests.webapp.chest_helpers import TWO, chest_row, owned, pick, to_the_video
from tests.webapp.conftest import auth
from tests.webapp.deck_helpers import give, moves, user_row
from tests.webapp.test_sale_chests import _orders

pytestmark = pytest.mark.usefixtures("new_game_on")
ONE = TWO // 2


async def _some(
    web: TestClient, play_id: int, chests: object, price: int | None
) -> tuple[int, dict]:
    resp = await pick(web, play_id, "some", price=price, chests=chests)
    await asyncio.gather(*web.app[TASKS])
    return resp.status, await resp.json()


async def _kept(maker: async_sessionmaker, play_id: int) -> int | None:
    async with maker() as session:
        play = await session.get(GamePlay, play_id)
        assert play is not None
        return play.deck_kept


async def test_two_at_once_cost_one_and_the_third_waits(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await to_the_video(web, sessionmaker)
    play_id, before = body["play_id"], (await owned(sessionmaker, body["order_id"]))[0]
    await give(sessionmaker, tries=(1, 9))
    status, two = await _some(web, play_id, [2, 0], ONE)
    assert (status, two["outcome"], two["chest"], two["rest"]) == (200, "one", 2, "held")
    assert (two["taken"], two["tries"]) == ([0, 2], 7)
    assert two["offer"] is not None  # the scenario's offer, as with any other choice
    lines, state, mine = await owned(sessionmaker, body["order_id"])
    assert (lines, mine) == ([before[0], before[2]], 2) and state != "cancelled"
    row = await chest_row(sessionmaker, play_id)
    assert (row.paid_tries, row.paid_bought, row.taken) == (3, 2, 5)
    assert (await owned(sessionmaker, row.rest_order_id))[:2] == ([before[1]], "pending")
    _, last = await _some(web, play_id, [1], ONE)
    assert (last["rest"], last["taken"], last["tries"]) == ("taken", [0, 1, 2], 4)
    assert (await owned(sessionmaker, row.rest_order_id))[:2] == ([before[1]], "delivered")
    assert await _kept(sessionmaker, play_id) == 3 and await moves(sessionmaker) == []


async def test_after_the_free_one_each_is_bought_alone(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await to_the_video(web, sessionmaker)
    play_id, before = body["play_id"], (await owned(sessionmaker, body["order_id"]))[0]
    await give(sessionmaker, tries=(0, 6))
    status, free = await _some(web, play_id, [1], 0)
    assert (status, free["taken"], free["tries"]) == (200, [1], 6)
    _, second = await _some(web, play_id, [2], ONE)
    assert (second["rest"], second["taken"], second["tries"]) == ("held", [1, 2], 3)
    row = await chest_row(sessionmaker, play_id)
    assert (await owned(sessionmaker, row.rest_order_id))[:2] == ([before[0]], "pending")
    assert sum(n for state, n in await _orders(sessionmaker) if state != "pending") >= 2
    for chests in ([2], [1, 2], [2, 0]):  # all or nothing: chest 0 is not sold alone
        assert (await _some(web, play_id, chests, ONE))[1]["tries"] == 3
    done = await (await pick(web, play_id, "skip")).json()
    assert (done["rest"], done["taken"]) == ("gone", [1, 2])
    assert (await owned(sessionmaker, row.rest_order_id))[1:] == ("cancelled", 0)
    assert await _kept(sessionmaker, play_id) == 2


async def test_all_three_at_once_are_open_all(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await to_the_video(web, sessionmaker)
    await give(sessionmaker, tries=(0, 7))
    status, answer = await _some(web, body["play_id"], [1, 0, 2], TWO)
    assert (status, answer["outcome"], answer["chest"], answer["rest"]) == (200, "all", None, None)
    assert (answer["taken"], answer["tries"]) == ([0, 1, 2], 1)
    again = (await _some(web, body["play_id"], [1, 0, 2], TWO))[1]
    assert (again["taken"], again["tries"]) == ([0, 1, 2], 1)


async def test_a_lost_answer_asked_again_pays_once(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await to_the_video(web, sessionmaker)
    await give(sessionmaker, tries=(0, 9))
    first, again = [(await _some(web, body["play_id"], [0, 1], ONE))[1] for _ in range(2)]
    assert again == first and (await user_row(sessionmaker)).tries_balance == 6
    # the page that never heard of its free chest shows too little for the next two
    status, told = await _some(web, body["play_id"], [2], 0)
    assert (status, told["error"]) == (409, "price_changed")
    assert (await user_row(sessionmaker)).tries_balance == 6


@pytest.mark.parametrize("free", [False, True])
async def test_too_few_tries_take_nothing(
    web: TestClient, sessionmaker: async_sessionmaker, free: bool
) -> None:
    body = await to_the_video(web, sessionmaker)
    await give(sessionmaker, stars=100, tries=(1, 1))
    if free:
        await _some(web, body["play_id"], [0], 0)
    status, answer = await _some(web, body["play_id"], [1] if free else [0, 1], ONE)
    assert (status, answer["error"]) == (400, "no_tries")
    row, user = await chest_row(sessionmaker, body["play_id"]), await user_row(sessionmaker)
    assert (user.tries_balance, user.game_stars, row.taken) == (2, 100, int(free))
    assert row.outcome == ("one" if free else None)


@pytest.mark.parametrize("free", [False, True])
@pytest.mark.parametrize("chests", [None, [], 1, "01", [3], [-1], [1, 1], [None, 1], [True], ["1"]])
async def test_what_is_not_a_choice_is_refused(
    web: TestClient, sessionmaker: async_sessionmaker, chests: object, free: bool
) -> None:
    body = await to_the_video(web, sessionmaker)
    await give(sessionmaker, tries=(0, 9))
    if free:
        await _some(web, body["play_id"], [0], 0)
    sent = {"play_id": body["play_id"], "action": "some", "chests": chests, "price": ONE}
    assert (await web.post("/api/play/chest", headers=auth(), json=sent)).status == 400
    assert (await user_row(sessionmaker)).tries_balance == 9
