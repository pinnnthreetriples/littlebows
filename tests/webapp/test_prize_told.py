"""The message with the videos won in the game is not lost: neither to a connection that broke nor to
a bot that stopped. The job sends it, once."""

import asyncio
from datetime import timedelta
from typing import Any

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest, TelegramForbiddenError
from aiogram.methods import TelegramMethod
from aiohttp.test_utils import TestClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import Order
from shop_bot.repos.uow import Uow
from shop_bot.services import user_admin
from shop_bot.services.games import deliver
from shop_bot.services.games.deliver import send_prize
from shop_bot.webapp import api
from shop_bot.webapp.keys import TASKS
from shop_bot.webapp.server import _finish_deliveries
from tests.flaky_telegram import Failure, lost, server, wait
from tests.handlers.harness import TEST_TOKEN
from tests.unit.test_one_delivered_message import SlowFirst
from tests.webapp.conftest import LINKS, PLAYER, open_game
from tests.webapp.prize_helpers import MINUTE, Shop, heard, untold, won
from tests.webapp.prize_helpers import bot as bot
from tests.webapp.prize_helpers import shop as shop
from tests.webapp.prize_helpers import telegram as telegram

pytestmark = pytest.mark.usefixtures("new_game_on")


def _refused(method: TelegramMethod[Any]) -> TelegramBadRequest:
    return TelegramBadRequest(method, "chat not found")


def _blocked(method: TelegramMethod[Any]) -> TelegramForbiddenError:
    return TelegramForbiddenError(method, "bot was blocked by the user")


def _broken_pipe(_method: object) -> OSError:
    return ConnectionResetError("the connection broke")


async def test_a_bot_that_stops_sends_the_waiting_prize_first(
    web: TestClient, shop: Shop, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(api, "REVEAL_WAIT", 30.0)
    await won(web, shop.maker)
    assert shop.heard() == []
    await _finish_deliveries(web.app)
    assert len(shop.heard()) == 1
    await shop.job(5 * MINUTE)
    assert len(shop.heard()) == 1


async def test_a_prize_whose_bot_was_killed_is_sent_once_it_was_surely_shown(
    web: TestClient, shop: Shop, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(api, "REVEAL_WAIT", 30.0)
    await won(web, shop.maker)
    for task in list(web.app[TASKS]):  # the process is gone with everything it was at
        task.cancel()
    await asyncio.gather(*web.app[TASKS], return_exceptions=True)
    shop.now += timedelta(seconds=25)
    await shop.tick()  # the wheel may still spin
    assert shop.heard() == []
    await shop.job(5 * MINUTE)
    [message] = shop.heard()
    assert len(set(LINKS) & set(message.splitlines())) == 2


@pytest.mark.parametrize("failure", [lost, server, wait, _broken_pipe])
async def test_the_prize_comes_once_telegram_is_back(
    web: TestClient, shop: Shop, failure: Failure
) -> None:
    shop.telegram.fail("Send", failure)
    await won(web, shop.maker)
    await asyncio.gather(*web.app[TASKS])
    await shop.job(3 * MINUTE)
    assert shop.telegram.failed and shop.heard() == []
    shop.telegram.failure = None
    await shop.job(30 * MINUTE)
    assert len(shop.heard()) == 1


@pytest.mark.parametrize("failure", [_refused, _blocked])
async def test_a_refusal_is_not_asked_again(shop: Shop, failure: Failure) -> None:
    order_id = await untold(shop.maker)
    shop.telegram.fail("Send", failure)
    await send_prize(shop.bot, shop.maker, order_id)
    asked = shop.telegram.failed.count(PLAYER)
    await shop.job(10 * MINUTE)
    assert asked and shop.telegram.failed.count(PLAYER) == asked


async def test_an_admins_gift_comes_once_telegram_is_back_too(shop: Shop) -> None:
    await open_game(shop.maker)
    async with shop.maker() as session:
        order = await user_admin.give_videos(Uow(session), PLAYER, 1)
        await session.commit()
    shop.telegram.fail("Send", lost)
    await send_prize(shop.bot, shop.maker, order.id)
    shop.telegram.failure = None
    await shop.job(10 * MINUTE)
    assert len(shop.heard(order.content)) == 1


async def test_a_telegram_that_is_down_is_asked_once_a_tick_and_a_deaf_chat_stops_no_other(
    shop: Shop,
) -> None:
    for number in range(3):
        await untold(shop.maker, content=LINKS[number])
    shop.telegram.fail("Send", lost)
    await shop.job(MINUTE)
    assert shop.telegram.failed == [PLAYER]
    shop.telegram.failure = None
    await shop.tick()  # the first one waits, the others do not
    assert [message.splitlines()[-1] for message in shop.heard()] == LINKS[1:3]
    await shop.job(2 * MINUTE)
    assert len(shop.heard()) == 3


async def test_a_prize_that_breaks_stops_no_other(
    shop: Shop, monkeypatch: pytest.MonkeyPatch
) -> None:
    broken, _good = await untold(shop.maker), await untold(shop.maker, content=LINKS[1])
    real = deliver.prize_screen

    async def screen(uow: Uow, bot: Bot, order: Order):
        if order.id == broken:
            raise RuntimeError("a bug")
        return await real(uow, bot, order)

    with monkeypatch.context() as bug:
        bug.setattr(deliver, "prize_screen", screen)
        await shop.job(2 * MINUTE)
    assert [message.splitlines()[-1] for message in shop.heard()] == [LINKS[1]]
    await shop.job(10 * MINUTE)
    assert len(shop.heard()) == 2


async def test_a_mark_the_database_did_not_take_repeats_nothing(shop: Shop) -> None:
    order_id = await untold(shop.maker)
    async with shop.maker() as session:
        full = "SELECT RAISE(ABORT, 'the disk is full')"
        await session.execute(
            text(f"CREATE TRIGGER full BEFORE UPDATE ON orders BEGIN {full}; END")
        )
        await session.commit()
    await shop.job(20 * MINUTE)
    async with shop.maker() as session:
        await session.execute(text("DROP TRIGGER full"))
        await session.commit()
    await shop.job(20 * MINUTE)
    async with shop.maker() as session:
        order = await session.get(Order, order_id)
        assert order is not None and order.notified_at is not None
    assert len(shop.heard()) == 1


@pytest.mark.parametrize("first", ["the play", "the job"])
async def test_the_play_and_the_job_at_the_same_moment_send_once(
    filedb: async_sessionmaker, first: str
) -> None:
    order_id = await untold(filedb)
    telegram = SlowFirst()
    bot = Bot(TEST_TOKEN, session=telegram)

    async def job() -> None:
        async with filedb() as session:
            await deliver.send_left(Uow(session), bot, filedb)

    async def normal() -> None:
        await send_prize(bot, filedb, order_id)

    one, other = (normal, job) if first == "the play" else (job, normal)
    slow = asyncio.create_task(one())
    await telegram.asked.wait()
    await other()
    telegram.answer.set()
    await slow
    await other()
    assert len(heard(telegram)) == 1
