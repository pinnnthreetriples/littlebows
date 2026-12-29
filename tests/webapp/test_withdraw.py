"""The stars withdrawal: immediate eligibility (no 21-day lock), minimum threshold, partial
withdrawal up to the wagering cap, idempotency, and wallet history (services/games/withdraw.py)."""

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services.games import profile
from tests.webapp.conftest import ADMIN, PLAYER, auth, open_game
from tests.webapp.deck_helpers import give, moves, user_row
from tests.webapp.withdraw_helpers import MIN, deposit, ready, state, take, wager_once

pytestmark = pytest.mark.usefixtures("new_game_on")


async def test_a_fresh_player_sees_withdrawal_requirements(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    assert await state(web) == {
        "min": MIN,
        "available": 0,
        "need_deposit": True,
        "wager_left": MIN,
        "pending": 0,
    }


async def test_fresh_user_with_wager_withdraws_immediately_without_entering_room(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=0, stars=600)
    await deposit(sessionmaker, stars=50, wager=600)
    assert (await user_row(sessionmaker)).withdraw_started_at is None
    assert await state(web) == {
        "min": MIN,
        "available": 600,
        "need_deposit": False,
        "wager_left": 0,
        "pending": 0,
    }
    resp = await take(web)
    body = await resp.json()
    assert resp.status == 200 and (body["amount"], body["stars_balance"]) == (600, 0)
    assert body["withdraw"]["pending"] == 600 and body["withdraw"]["available"] == 0


async def test_removed_window_endpoints_are_gone(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    for path in ("/api/room/enter", "/api/withdraw/seen"):
        resp = await web.post(path, headers=auth(), json={})
        assert resp.status == 404, path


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


async def test_a_repeated_request_takes_nothing_more(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await ready(sessionmaker, stars=650)
    first = await (await take(web)).json()
    again = await (await take(web)).json()
    assert first == again and first["amount"] == 650 and first["withdraw"]["available"] == 0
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


async def test_gates_disabled_lets_any_min_balance_out(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("withdraw_require_deposit", "0")
        await uow.settings.set("withdraw_wager_x", "0")
        await uow.commit()
    await give(sessionmaker, stars=MIN + 20)
    assert await state(web) == {
        "min": MIN,
        "available": MIN + 20,
        "need_deposit": False,
        "wager_left": 0,
        "pending": 0,
    }
    resp = await take(web)
    assert resp.status == 200 and (await resp.json())["amount"] == MIN + 20


async def test_the_profile_line_follows_balance_and_gates(
    sessionmaker: async_sessionmaker,
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1, stars=70)
    await deposit(sessionmaker, stars=50, wager=MIN)

    async def found() -> profile.Withdrawal | None:
        async with sessionmaker() as session:
            return await profile.withdrawal(Uow(session), PLAYER)

    assert await found() == profile.Withdrawal(short=MIN - 70)
    await give(sessionmaker, keys=1, stars=MIN)
    assert await found() == profile.Withdrawal(stars=MIN)


@pytest.fixture(autouse=True)
async def _wager_once(sessionmaker: async_sessionmaker) -> None:
    """These tests are of the withdrawal, not of its wagering gate (test_withdraw_antifraud)."""
    await wager_once(sessionmaker)
