"""The two accounts of the game wallet (the owner, 2026-12-19: bought stars are only to play with,
won stars can be taken out): where a top-up and a win go, what a spend takes first, and that a
withdrawal takes the won stars alone (repos/wallet.py, services/games/withdraw.py)."""

import pytest
from aiogram import Bot
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services.games.withdraw_notice import send_notices
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.deck_helpers import give, moves, play, user_row
from tests.webapp.withdraw_helpers import DAYS, MIN, deposit, state, take, wager_once, window

pytestmark = pytest.mark.usefixtures("new_game_on")


async def _accounts(maker: async_sessionmaker) -> tuple[int, int]:
    """(to play with, to take out)"""
    row = await user_row(maker)
    return row.game_stars - row.game_stars_out, row.game_stars_out


async def _change(maker: async_sessionmaker, amount: int, kind: str) -> bool:
    async with maker() as session:
        uow = Uow(session)
        done = await uow.wallet.change(PLAYER, amount, kind)
        await uow.commit()
        return done is not None


async def test_a_topup_is_to_play_with_and_a_win_can_be_taken_out(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    assert await _change(sessionmaker, 100, "topup") and await _change(sessionmaker, 50, "win")
    assert await _accounts(sessionmaker) == (100, 50)
    body = await (await web.get("/api/state", headers=auth())).json()
    assert body["stars"] == 150 and body["wallet"] == {"play": 100, "out": 50}


async def test_a_spend_takes_the_stars_to_play_with_first(
    sessionmaker: async_sessionmaker, web: TestClient
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, stars=150, out=50)
    assert await _change(sessionmaker, -80, "spin")
    assert await _accounts(sessionmaker) == (20, 50)
    assert not await _change(sessionmaker, -21, "spin")  # the won ones are never played
    assert await _accounts(sessionmaker) == (20, 50)
    assert await _change(sessionmaker, -30, "refund")  # 20 to play with, then 10 of the won
    assert await _accounts(sessionmaker) == (0, 40)


async def test_a_paid_play_spends_bought_stars_and_leaves_the_won(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 1),))
    assert (await play(web, game_id, tier_id, "free-req-0001")).status == 200
    await give(sessionmaker, stars=130, out=100)
    resp = await play(web, game_id, tier_id, "paid-req-0001", pay="stars")
    assert resp.status == 200 and (await resp.json())["stars_balance"] == 105
    assert await _accounts(sessionmaker) == (5, 100)


async def test_a_withdrawal_takes_the_won_stars_alone(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1, stars=MIN + 300, out=MIN + 50)
    await deposit(sessionmaker, stars=50, wager=MIN + 50)
    await window(sessionmaker, DAYS + 1)
    assert (await state(web))["available"] == MIN + 50
    resp = await take(web)
    body = await resp.json()
    assert resp.status == 200 and (body["amount"], body["stars_balance"]) == (MIN + 50, 250)
    assert await _accounts(sessionmaker) == (250, 0)
    assert await moves(sessionmaker) == [
        ("topup", 50, 1),
        ("spin", -(MIN + 50), 1),
        ("withdraw", -(MIN + 50), None),
    ]


async def test_bought_stars_do_not_reach_the_minimum(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1, stars=MIN * 5, out=MIN - 1)
    await window(sessionmaker, DAYS + 1)
    assert (await state(web))["available"] == 0
    resp = await take(web)
    assert resp.status == 400 and (await resp.json())["error"] == "below_min"
    assert await _accounts(sessionmaker) == (MIN * 4 + 1, MIN - 1)
    async with sessionmaker() as session:  # and the bot does not call them to take stars out
        assert await send_notices(Uow(session), bot, config) == 0


@pytest.fixture(autouse=True)
async def _wager_once(sessionmaker: async_sessionmaker) -> None:
    """These tests are of the withdrawal, not of its wagering gate (test_withdraw_antifraud)."""
    await wager_once(sessionmaker)


async def test_a_gift_for_days_in_a_row_is_taken_out_with_the_won_stars(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1, stars=MIN - 10, out=MIN - 10)
    await deposit(sessionmaker, stars=50, wager=MIN)
    await window(sessionmaker, DAYS + 1)
    assert (await state(web))["available"] == 0
    assert await _change(sessionmaker, 10, "streak")
    assert (await state(web))["available"] == MIN
    resp = await take(web)
    assert resp.status == 200 and (await resp.json())["amount"] == MIN
    assert await _accounts(sessionmaker) == (0, 0)
