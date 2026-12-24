"""«some»: one to three of the discount's chests for one payment and in one order
(services/games/sale.py)."""

import asyncio

import pytest
from aiohttp import ClientResponse
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services.games import sale
from shop_bot.services.lifetime import utc_now
from shop_bot.webapp.keys import TASKS
from tests.reels_setup import prize, run, setup
from tests.webapp.conftest import PLAYER, auth
from tests.webapp.deck_helpers import give, moves, user_row
from tests.webapp.test_sale_chests import _act, _orders, _row, _won

pytestmark = pytest.mark.usefixtures("new_game_on")


async def _some(web: TestClient, play_id: int, chests: object) -> ClientResponse:
    body = {"play_id": play_id, "action": "some", "chests": chests}
    return await web.post("/api/play/sale", headers=auth(), json=body)


async def _delivered(web: TestClient, maker: async_sessionmaker) -> list[tuple[str, int]]:
    await asyncio.gather(*web.app[TASKS])
    return sorted(await _orders(maker))


async def test_two_picked_are_one_payment_and_one_order(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await _won(web, sessionmaker)
    play_id, peeks = body["play_id"], body["sale"]["peeks"]
    await give(sessionmaker, stars=300)
    two = await (await _some(web, play_id, [2, 0])).json()
    assert (two["state"], two["bought"], two["taken"], two["stars_balance"]) == (
        "rest",
        2,
        [0, 2],
        180,
    )
    assert await moves(sessionmaker) == [("chests", -120, play_id)]
    assert await _delivered(web, sessionmaker) == [("delivered", 2), ("pending", 1)]
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert last["sale"]["peeks"] == ["", peeks[1], ""]  # the one left keeps its own piece
    rest = await (await _act(web, play_id, "rest")).json()
    assert (rest["state"], rest["bought"], rest["stars_balance"]) == ("done", 3, 120)
    assert await _delivered(web, sessionmaker) == [("delivered", 1), ("delivered", 2)]


@pytest.mark.parametrize("first", [None, 1])
async def test_all_that_are_left_end_the_offer(
    web: TestClient, sessionmaker: async_sessionmaker, first: int | None
) -> None:
    play_id = (await _won(web, sessionmaker))["play_id"]
    await give(sessionmaker, stars=300)
    if first is not None:
        await _act(web, play_id, "one", first)
    left = [n for n in range(3) if n != first]
    done = await (await _some(web, play_id, left)).json()
    assert (done["state"], done["bought"], done["stars_balance"]) == ("done", 3, 120)
    assert sum(videos for _, videos in await _delivered(web, sessionmaker)) == 3


async def test_a_repeat_and_a_chest_bought_already_change_nothing(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    play_id = (await _won(web, sessionmaker))["play_id"]
    await give(sessionmaker, stars=300)
    two = await (await _some(web, play_id, [0, 1])).json()
    for chests in ([0, 1], [1, 2], [1]):  # all or nothing: chest 2 is not sold alone
        again = await _some(web, play_id, chests)
        assert (again.status, await again.json()) == (200, two)
    assert await moves(sessionmaker) == [("chests", -120, play_id)]
    assert await _delivered(web, sessionmaker) == [("delivered", 2), ("pending", 1)]


async def test_too_few_stars_for_all_picked_buys_none(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    play_id = (await _won(web, sessionmaker))["play_id"]
    await give(sessionmaker, stars=100)
    resp = await _some(web, play_id, [0, 1])
    assert (resp.status, (await resp.json())["error"]) == (400, "no_stars")
    assert (await user_row(sessionmaker)).game_stars == 100 and await moves(sessionmaker) == []
    row = await _row(sessionmaker, play_id)
    assert (row.state, row.taken, row.bought) == ("held", 0, 0)
    assert await _orders(sessionmaker) == [("pending", 3)]


@pytest.mark.parametrize(
    "chests", [None, [], 1, "01", [3], [-1], [0, 0], [0, 1, 2, 0], [None, 1], [True], ["1"], [1.0]]
)
async def test_what_is_not_a_choice_is_refused(
    web: TestClient, sessionmaker: async_sessionmaker, chests: object
) -> None:
    play_id = (await _won(web, sessionmaker))["play_id"]
    await give(sessionmaker, stars=300)
    assert (await _some(web, play_id, chests)).status == 400
    assert (await user_row(sessionmaker)).game_stars == 300


async def test_after_the_end_the_answer_is_how_it_stands(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    play_id = (await _won(web, sessionmaker))["play_id"]
    await give(sessionmaker, stars=300)
    await _act(web, play_id, "skip")
    late = await (await _some(web, play_id, [0, 1])).json()
    assert (late["state"], late["bought"], late["stars_balance"]) == ("done", 0, 300)


@pytest.mark.parametrize(
    ("taps", "bought", "paid"),
    [
        ([("some", [0, 1]), ("some", [0, 1])], {2}, {60}),  # a double tap
        ([("some", [0, 1]), ("some", [1, 2])], {2}, {60}),  # only one of them finds its chests
        ([("some", [0, 1]), ("one", [1])], {1, 2}, {30, 60}),
        ([("some", [0, 1, 2]), ("all", [])], {3}, {90}),
        ([("some", [0, 1]), ("one", [2])], {3}, {90}),
    ],
)
async def test_two_taps_at_once_never_pay_twice_for_a_chest(
    filedb: async_sessionmaker, taps: list, bought: set[int], paid: set[int]
) -> None:
    async with filedb() as session:
        uow = Uow(session)
        await setup(uow, prize("discount", 50), user_id=PLAYER, game_stars=500)
        await uow.settings.set("video_price_stars", "60")
        await uow.commit()
        play_id = (await run(uow, "won", user_id=PLAYER)).play_id

    async def tap(action: str, chests: list[int]) -> int | None:
        async with filedb() as session:
            uow, now = Uow(session), utc_now()
            row = await uow.sale.of_play(play_id)
            assert row is not None
            now = row.created_at
            return (await sale.choose(uow, PLAYER, play_id, action, chests, now))[1]

    sent = [order for order in await asyncio.gather(*(tap(*one) for one in taps)) if order]
    async with filedb() as session:
        uow = Uow(session)
        row, user = await uow.sale.of_play(play_id), await uow.users.get(PLAYER)
        assert row is not None and user is not None
        assert row.bought in bought and row.paid in paid and row.paid == row.bought * 30
        assert user.game_stars == 500 - row.paid and row.taken.bit_count() == row.bought
        contents = []
        for order_id in sent:
            order = await uow.orders.get(order_id)
            assert order is not None and order.status == "delivered"
            contents += order.content.splitlines()
        assert len(contents) == len(set(contents)) == row.bought  # each video went out once
