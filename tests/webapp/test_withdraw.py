"""The stars withdrawal: the window (none, run, ready), the entry into the room that starts it, taking
the whole balance out once, and what the history shows (services/games/withdraw.py)."""

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services.games import profile
from tests.webapp.conftest import ADMIN, PLAYER, auth, open_game
from tests.webapp.deck_helpers import give, moves, user_row
from tests.webapp.withdraw_helpers import (
    DAYS,
    MIN,
    deposit,
    enter,
    ready,
    state,
    take,
    wager_once,
    window,
)

pytestmark = pytest.mark.usefixtures("new_game_on")
DAY = 86400


async def test_without_a_window_the_state_is_none(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    assert await state(web) == {
        "state": "none",
        "left": 0,
        "days": DAYS,
        "min": MIN,
        "available": 0,
        "ask": False,
        "need_deposit": False,
        "wager_left": 0,
        "pending": 0,
    }


async def test_an_entry_without_a_key_opens_no_window(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    body = await enter(web)
    assert body["opened_now"] is False and body["withdraw"]["state"] == "none"
    assert (await user_row(sessionmaker)).withdraw_started_at is None


async def test_the_first_entry_with_a_key_opens_it_once(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1)
    first = await enter(web)
    assert first["opened_now"] is True
    assert (
        first["withdraw"]["state"] == "run"
        and DAYS * DAY - 5 <= first["withdraw"]["left"] <= DAYS * DAY
    )
    started = (await user_row(sessionmaker)).withdraw_started_at
    second = await enter(web)
    assert second["opened_now"] is False and second["withdraw"]["state"] == "run"
    assert (await user_row(sessionmaker)).withdraw_started_at == started
    assert (await state(web))["state"] == "run"


async def test_the_three_states_and_the_seconds_left(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1, stars=MIN + 50)
    await deposit(sessionmaker, stars=50, wager=MIN + 50)
    await window(sessionmaker, 20)
    run = await state(web)
    assert run["state"] == "run" and DAY - 5 <= run["left"] <= DAY and run["available"] == 0
    assert run["ask"] is False
    await window(sessionmaker, DAYS)
    done = await state(web)
    assert done == {**done, "state": "ready", "left": 0, "available": MIN + 50, "ask": True}


async def test_the_minimum_is_the_edge(web: TestClient, sessionmaker: async_sessionmaker) -> None:
    await open_game(sessionmaker)
    await ready(sessionmaker, stars=MIN - 1)
    assert (await state(web))["available"] == 0
    resp = await take(web)
    assert resp.status == 400 and (await resp.json())["error"] == "below_min"
    assert (await user_row(sessionmaker)).game_stars == MIN - 1
    assert await moves(sessionmaker) == [("topup", 50, 1), ("spin", -MIN, 1)]
    await give(sessionmaker, keys=1, stars=MIN)
    resp = await take(web, "wd-req-00002")
    body = await resp.json()
    assert resp.status == 200 and (body["amount"], body["stars_balance"]) == (MIN, 0)


async def test_no_window_or_a_running_one_is_not_ready(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1, stars=500)
    for days_ago in (None, 3):
        await window(sessionmaker, days_ago)
        resp = await take(web)
        assert resp.status == 400 and (await resp.json())["error"] == "not_ready"
    assert (await user_row(sessionmaker)).game_stars == 500


async def test_a_repeated_request_takes_nothing_more(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await ready(sessionmaker, stars=650)
    first = await (await take(web)).json()
    again = await (await take(web)).json()
    assert first == again and first["amount"] == 650 and first["withdraw"]["state"] == "none"
    await give(sessionmaker, keys=1, stars=40)  # the same id must not take these
    assert (await take(web)).status == 200
    assert (await user_row(sessionmaker)).game_stars == 40
    assert await moves(sessionmaker) == [
        ("topup", 50, 1),
        ("spin", -650, 1),
        ("withdraw", -650, None),
    ]


async def test_another_players_request_id_is_refused(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await ready(sessionmaker, stars=650)
    assert (await take(web)).status == 200
    resp = await web.post("/api/withdraw", headers=auth(ADMIN), json={"request_id": "wd-req-00001"})
    assert resp.status == 400
    assert await moves(sessionmaker) == [
        ("topup", 50, 1),
        ("spin", -650, 1),
        ("withdraw", -650, None),
    ]


async def test_after_a_withdrawal_a_new_window_starts_at_the_next_entry(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await ready(sessionmaker)
    await take(web)
    after = await state(web)
    assert (after["state"], after["ask"]) == ("none", False)
    row = await user_row(sessionmaker)
    assert row.withdraw_started_at is None and row.game_stars == 0
    again = await enter(web)  # still has the key
    assert again["opened_now"] is True and again["withdraw"]["state"] == "run"


async def test_seen_clears_the_ask_of_this_window(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await ready(sessionmaker)
    assert (await state(web))["ask"] is True
    resp = await web.post("/api/withdraw/seen", headers=auth(), json={})
    assert resp.status == 200
    assert (await state(web))["ask"] is False
    await take(web)
    await enter(web)
    await window(sessionmaker, DAYS + 1)
    assert (await state(web))["ask"] is True  # a new window asks again


async def test_the_history_shows_the_withdrawal(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await ready(sessionmaker, stars=530)
    await take(web)
    page = await (await web.get("/api/wallet/history", headers=auth())).json()
    assert [(i["kind"], i["amount"]) for i in page["items"]] == [
        ("withdraw", -530),
        ("spin", -530),
        ("topup", 50),
    ]


async def test_a_bad_request_id_is_refused(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    resp = await web.post("/api/withdraw", headers=auth(), json={"request_id": ""})
    assert resp.status == 400


async def test_the_profile_line_follows_the_window(sessionmaker: async_sessionmaker) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1, stars=70)
    await deposit(sessionmaker, stars=50, wager=MIN)

    async def found() -> profile.Withdrawal | None:
        async with sessionmaker() as session:
            return await profile.withdrawal(Uow(session), PLAYER)

    assert await found() == profile.Withdrawal(opened=False)
    await window(sessionmaker, 5)
    assert await found() == profile.Withdrawal(opened=True, days_left=16)
    await window(sessionmaker, DAYS + 1)
    assert await found() == profile.Withdrawal(opened=True, short=MIN - 70)
    await give(sessionmaker, keys=1, stars=MIN)
    assert await found() == profile.Withdrawal(opened=True, stars=MIN)


@pytest.fixture(autouse=True)
async def _wager_once(sessionmaker: async_sessionmaker) -> None:
    """These tests are of the withdrawal, not of its wagering gate (test_withdraw_antifraud)."""
    await wager_once(sessionmaker)
