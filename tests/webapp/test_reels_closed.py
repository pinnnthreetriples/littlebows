"""«Барабаны» switched off while a player is in them: a new spin is refused, and everything spun
before still answers. The gears over the API are here too."""

from random import Random

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import Game
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.games.reels import gears
from shop_bot.services.games.reels import spin as spin_module
from shop_bot.services.games.reels.terms import SWITCH
from shop_bot.webapp import api_reels
from tests.reels_setup import past, prize, written
from tests.webapp.conftest import ADMIN, PLAYER, auth
from tests.webapp.contract_shapes import check
from tests.webapp.reels_helpers import shop, spin


@pytest.fixture(autouse=True)
def _seeded(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(spin_module, "_RNG", Random(5))  # noqa: S311 - repeatable draws
    monkeypatch.setattr(api_reels, "SPIN_PAUSE", 0.0)


async def _switch(maker: async_sessionmaker, key: str, on: bool) -> None:
    async with maker() as session:
        await Uow(session).settings.set(key, "1" if on else "0")
        await session.commit()


async def _get(web: TestClient, path: str, user_id: int = PLAYER) -> dict:
    resp = await web.get(path, headers=auth(user_id))
    assert resp.status == 200
    return await resp.json()


def _without_gears(body: dict) -> dict:
    """The spin as it is told while the reels are closed: no round can come."""
    reels = body["reels"]
    return body | {"reels": reels | {"gears": reels["gears"] | {"next": None}}}


async def _count(maker: async_sessionmaker) -> tuple[int, int, int, int]:
    async with maker() as session:
        return await written(Uow(session))


async def test_only_admins_spin_until_the_reels_are_on(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    await shop(sessionmaker, prize("stars", 7), on=False)

    async def seen(user_id: int) -> tuple[bool, bool, bool, int]:
        state = await _get(web, "/api/state", user_id)
        page = await _get(web, "/api/reels", user_id)
        return state["reels"], state["reels_preview"], page["open"], len(page["prizes"])

    assert await seen(PLAYER) == (False, False, False, 0)
    assert await seen(ADMIN) == (True, True, True, 1)  # and he is told that he alone sees them
    status, body = await spin(web, "reel-0001")
    assert (status, body["error"]) == (409, "reels_off") and body["message"]
    assert await _count(sessionmaker) == (0, 0, 0, 0)
    async with sessionmaker() as session:
        assert await Uow(session).reels.stats.refusals("2000-01-01") == {"reels_off": 1}
    await _switch(sessionmaker, SWITCH, True)
    assert await seen(PLAYER) == (True, False, True, 1)
    assert await seen(ADMIN) == (True, False, True, 1)
    assert (await spin(web, "reel-0001"))[0] == 200


async def test_a_spin_whose_answer_was_lost_is_answered_after_the_closing(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    await shop(sessionmaker, prize("stars", 7))
    first = (await spin(web, "reel-0001"))[1]
    await _switch(sessionmaker, SWITCH, False)
    async with sessionmaker() as session:  # and he has bought tries since
        user = await session.get(User, PLAYER)
        assert user is not None
        user.game_tries += 10
        await session.commit()
    before = await _count(sessionmaker)
    status, again = await spin(web, "reel-0001")
    assert status == 200
    assert again == _without_gears(first) | {"tries": first["tries"] + 10}
    assert again["opened_now"] is True  # his first stars: he is told so now
    assert (await spin(web, "reel-0001", user_id=ADMIN))[0] == 400  # not his
    assert (await spin(web, "reel-0002"))[1]["error"] == "reels_off"
    assert await _count(sessionmaker) == before


@pytest.mark.parametrize(("kind", "amount"), [("videos", 2), ("discount", 30)])
async def test_an_unanswered_prize_waits_while_the_reels_are_closed(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    new_game_on: None,
    kind: str,
    amount: int,
) -> None:
    await shop(sessionmaker, prize(kind, amount))
    assert (await _get(web, "/api/state"))["reels_waits"] is False
    won = (await spin(web, "reel-0001"))[1]
    assert (await _get(web, "/api/state"))["reels_waits"] is True
    await _switch(sessionmaker, SWITCH, False)
    state, page = await _get(web, "/api/state"), await _get(web, "/api/reels")
    assert (state["reels"], state["reels_waits"]) == (False, True)
    check(state, "ServerState")
    assert (page["open"], page["prizes"], page["gears"]) == (False, [], None)
    assert (page["gears_next"], page["last"]) == (None, "reel-0001")
    assert page["waits"] == [_without_gears(won)]
    # a page that knows nothing of the reels still gets the videos, as a held play of any game
    last = await _get(web, "/api/plays/last")
    assert (last["play_id"] if last else None) == (won["play_id"] if kind == "videos" else None)
    if last is not None:
        check(last, "Play")
    path, sent = "/api/play/choose", {"play_id": won["play_id"], "sell": []}
    if kind == "discount":
        path, sent = "/api/play/sale", {"play_id": won["play_id"], "action": "skip"}
    assert (await web.post(path, headers=auth(), json=sent)).status == 200
    assert (await _get(web, "/api/state"))["reels_waits"] is False


async def test_the_prizes_of_the_reels_wait_on_their_page_alone_while_they_are_open(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    await shop(sessionmaker, prize("videos", 2))
    won = (await spin(web, "reel-0001"))[1]
    assert await _get(web, "/api/plays/last") is None
    assert (await _get(web, "/api/reels"))["waits"] == [won]


async def test_a_round_of_gears_over_the_api(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    await shop(sessionmaker, prize("empty", 0, 10**9, 10**9), prize("coupon", 20))
    offered = [(await spin(web, f"reel-000{n}"))[1]["reels"]["gears"] for n in range(4)]
    seen = [(one["offered"], one["next"]) for one in offered]
    assert seen == [(False, 3), (False, 2), (False, 1), (True, 4)]
    page = await _get(web, "/api/reels")
    assert (page["gears"], page["gears_next"]) == ({"round": 4, "all": 8, "step": 5}, 4)
    assert (await _get(web, "/api/reels", ADMIN))["gears"] is None
    status, body = await spin(web, "reel-0010", round=99, caught=8)
    assert (status, body["error"]) == (409, "gears_gone") and body["message"]
    status, body = await spin(web, "reel-0010", round=4, caught=8)
    assert (status, body["reels"]["kind"]) == (200, "coupon")
    assert body["reels"]["gears"] == {"offered": False, "used": 8, "added": True, "next": 3}
    assert await spin(web, "reel-0010", round=4, caught=8) == (200, body)
    assert (await spin(web, "reel-0011", round=4, caught=8))[1]["error"] == "gears_gone"
    page = await _get(web, "/api/reels")
    assert (page["gears"], page["gears_next"]) == (None, 3)
    assert await _count(sessionmaker) == (5, 5, 0, 0)


async def test_the_page_learns_which_spin_was_the_last(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    """So that after a lost answer it asks again only for a spin that was made."""
    await shop(sessionmaker, prize("coupon", 20), game_tries=1)

    async def last(user_id: int = PLAYER) -> str | None:
        return (await _get(web, "/api/reels", user_id))["last"]

    assert await last() is None
    for request_id in ("reel-0001", "reel-0002"):
        assert (await spin(web, request_id))[0] == 200
        assert await last() == request_id
    assert (await spin(web, "reel-0003"))[1]["error"] == "no_tries"
    assert (await spin(web, "reel-0001"))[0] == 200  # a repeat is no new spin
    await _switch(sessionmaker, SWITCH, False)
    assert (await last(), await last(ADMIN)) == ("reel-0002", None)


async def test_the_state_tells_of_the_free_try_when_the_reels_alone_are_open(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    await shop(sessionmaker, prize("stars", 7))
    async with sessionmaker() as session:
        await session.execute(update(Game).values(enabled=False))
        await session.commit()

    async def seen() -> tuple[list, bool]:
        state = await _get(web, "/api/state")
        assert 0 < state["free_resets_in"] <= 24 * 3600
        return state["games"], state["free_available"]

    assert await seen() == ([], True)
    status, body = await spin(web, "reel-0001")
    assert (status, body["free"]) == (200, True)
    assert await seen() == ([], False)


async def test_a_round_waits_out_a_closing_and_the_gears_being_switched_off(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    await shop(sessionmaker, prize("empty", 0, 10**9, 10**9), prize("coupon", 20))
    async with sessionmaker() as session:
        offer = (await past(Uow(session), offers=True, user_id=PLAYER)).play_id
    await _switch(sessionmaker, SWITCH, False)
    assert (await spin(web, "reel-0001", round=offer, caught=8))[1]["error"] == "reels_off"
    await _switch(sessionmaker, SWITCH, True)
    await _switch(sessionmaker, gears.SWITCH, False)
    page = await _get(web, "/api/reels")
    assert (page["gears"]["round"], page["gears_next"]) == (offer, None)
    status, body = await spin(web, "reel-0001", round=offer, caught=0)
    shown = body["reels"]["gears"]
    assert (status, shown["used"], shown["next"]) == (200, 0, None)  # though none was caught
    assert (await _get(web, "/api/reels"))["gears"] is None


async def test_a_promise_that_cannot_be_kept_is_refused(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    await shop(sessionmaker, prize("empty", 0, 10**9, 10**9), prize("stars", 100))
    async with sessionmaker() as session:
        offer = (await past(Uow(session), offers=True, user_id=PLAYER)).play_id
    assert (await spin(web, "reel-0001", round=offer, caught=8))[1]["error"] == "nothing_to_win"
    assert (await _get(web, "/api/reels"))["gears"]["round"] == offer
