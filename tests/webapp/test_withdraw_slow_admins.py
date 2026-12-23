"""A withdrawal is told to every admin in turn: the player's request holds no connection meanwhile,
and the withdrawal stays when no admin can be told."""

import pytest
from aiogram import Bot
from aiohttp.test_utils import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from shop_bot.db.models.room import Payout
from tests.handlers.harness import TEST_TOKEN
from tests.slow_telegram import SlowTelegram
from tests.webapp.conftest import ADMIN, PLAYER, open_game
from tests.webapp.deck_helpers import user_row
from tests.webapp.withdraw_helpers import ready, take, wager_once

pytestmark = pytest.mark.usefixtures("new_game_on")


@pytest.fixture(params=[(), ("SendMessage",)], ids=["slow", "slow, then down"])
def telegram(request: pytest.FixtureRequest, engine: AsyncEngine) -> SlowTelegram:
    return SlowTelegram(engine, *request.param)


@pytest.fixture
def bot(telegram: SlowTelegram) -> Bot:
    return Bot(TEST_TOKEN, session=telegram)


async def test_admins_answering_slowly(
    web: TestClient, sessionmaker: async_sessionmaker, telegram: SlowTelegram
) -> None:
    await open_game(sessionmaker)
    await wager_once(sessionmaker)
    await ready(sessionmaker, stars=650)
    answer = await telegram.none_held(take(web), "SendMessage")
    assert answer.status == 200 and (await answer.json())["amount"] == 650
    assert [getattr(call, "chat_id", ADMIN) for call in telegram.calls] in ([ADMIN], [])
    async with sessionmaker() as session:
        [payout] = await session.scalars(select(Payout))
    assert (payout.user_id, payout.amount, payout.status) == (PLAYER, 650, "new")
    assert (await user_row(sessionmaker)).game_stars_out == 0
