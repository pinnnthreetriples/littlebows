"""The messages to the admins that are saved before they are sent (services/admin_alerts.py)."""

import asyncio
from collections.abc import Callable
from datetime import timedelta
from functools import partial

import pytest
from aiogram import Bot
from aiogram.types import InlineKeyboardMarkup
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from shop_bot.keyboards.builder import cb
from shop_bot.repos.admin_alerts import AdminAlertRepo
from shop_bot.repos.uow import Uow
from shop_bot.services import admin_alerts, jobs
from tests.flaky_telegram import Failure, flaky, lost, server, wait
from tests.handlers.harness import TEST_TOKEN
from tests.outbox import CONFIG, HELPER, MINUTE, job, left, pass_time, say, texts, told
from tests.slow_telegram import SlowTelegram

DAY = timedelta(days=1)
Clock = Callable[[timedelta], None]


@pytest.fixture
def later(monkeypatch: pytest.MonkeyPatch) -> Clock:
    """`later(MINUTE)`: a minute has passed since the test's start."""
    return partial(pass_time, monkeypatch)


async def test_a_message_that_arrived_leaves_nothing(sessionmaker: async_sessionmaker) -> None:
    bot, telegram = flaky()
    await say(sessionmaker, bot, "money")
    assert texts(telegram) == texts(telegram, HELPER) == ["money"]
    assert await left(sessionmaker) == []


async def test_one_admin_who_has_it_is_enough(sessionmaker: async_sessionmaker) -> None:
    bot, telegram = flaky()
    telegram.fail("Send", lost, times=1)
    await say(sessionmaker, bot, "money")
    assert (texts(telegram), texts(telegram, HELPER)) == ([], ["money"])
    assert await left(sessionmaker) == []


@pytest.mark.parametrize("failure", [lost, server, wait])
async def test_it_is_sent_again_once_telegram_is_back_the_buttons_too(
    sessionmaker: async_sessionmaker, later: Clock, failure: Failure
) -> None:
    bot, telegram = flaky()
    telegram.fail("Send", failure)
    await say(sessionmaker, bot, "money", rows=[[cb("Да", "adm:yes", "success")]], others="Ждите.")
    assert await left(sessionmaker) == ["money"]
    telegram.failure = None
    for minutes in (2, 4, 6):
        later(MINUTE * minutes)
        await job(sessionmaker, bot)
    [main], [other] = told(telegram), told(telegram, HELPER)
    assert isinstance(main.reply_markup, InlineKeyboardMarkup)
    [[button]] = main.reply_markup.inline_keyboard
    assert (button.text, button.callback_data, button.style) == ("Да", "adm:yes", "success")
    assert (main.text, other.text, other.reply_markup) == ("money", "money\n\nЖдите.", None)
    assert await left(sessionmaker) == []


async def test_the_whole_job_sends_what_a_dead_process_left(
    sessionmaker: async_sessionmaker, later: Clock
) -> None:
    """The process stopped between the commit and the send: the row is all there is."""
    async with sessionmaker() as session:
        uow = Uow(session)
        await admin_alerts.keep(uow, "money")
        await uow.commit()
    bot, telegram = flaky()
    later(MINUTE * 5)
    await jobs.tick(bot, sessionmaker, CONFIG)
    assert texts(telegram) == ["money"] and await left(sessionmaker) == []


async def test_a_message_of_a_rolled_back_event_never_goes_out(
    sessionmaker: async_sessionmaker, later: Clock
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await admin_alerts.keep(uow, "money")
        await uow.rollback()
    bot, telegram = flaky()
    later(DAY)
    await job(sessionmaker, bot)
    assert telegram.calls == []


async def test_the_job_leaves_alone_what_is_being_sent(
    sessionmaker: async_sessionmaker, engine: AsyncEngine, later: Clock
) -> None:
    telegram = SlowTelegram(engine)
    bot = Bot(TEST_TOKEN, session=telegram)
    sending = asyncio.create_task(say(sessionmaker, bot, "money"))
    async with asyncio.timeout(20):
        await telegram.asked.get()  # the first admin's message is on its way
        for minutes in (0, 1, 2):
            later(MINUTE * minutes)
            await job(sessionmaker, bot)
        telegram.answer.release()
        telegram.answer.release()
        await sending
    assert len(telegram.calls) == 2 and len(told(telegram)) == len(told(telegram, HELPER)) == 1
    assert await left(sessionmaker) == []


async def test_two_jobs_at_once_send_it_once(
    sessionmaker: async_sessionmaker, later: Clock, monkeypatch: pytest.MonkeyPatch
) -> None:
    bot, telegram = flaky()
    telegram.fail("Send", lost)
    await say(sessionmaker, bot, "money")
    telegram.failure = None
    later(MINUTE * 2)
    both, tried, taken = asyncio.Barrier(2), asyncio.Event(), []
    due, claim, attempt = AdminAlertRepo.due, AdminAlertRepo.claim, admin_alerts.attempt

    async def seen_by_both(*args) -> list[int]:
        found = await due(*args)
        await both.wait()
        return found

    async def noted(*args) -> bool:
        taken.append(await claim(*args))
        if len(taken) == 2:
            tried.set()
        return taken[-1]

    async def slow(*args) -> tuple[bool, list]:
        await tried.wait()  # Telegram answers the first one while the second one tries
        return await attempt(*args)

    monkeypatch.setattr(AdminAlertRepo, "due", seen_by_both)
    monkeypatch.setattr(AdminAlertRepo, "claim", noted)
    monkeypatch.setattr(admin_alerts, "attempt", slow)
    async with asyncio.timeout(20):
        await asyncio.gather(job(sessionmaker, bot), job(sessionmaker, bot))
    assert sorted(taken) == [False, True] and texts(telegram) == ["money"]


async def test_no_connection_is_held_while_telegram_answers(
    sessionmaker: async_sessionmaker, engine: AsyncEngine, later: Clock
) -> None:
    bot, telegram = flaky()
    telegram.fail("Send", lost)
    await say(sessionmaker, bot, "money")
    later(MINUTE * 2)
    slow = SlowTelegram(engine, "SendMessage")
    async with sessionmaker() as session:
        again = admin_alerts.send_left(Uow(session), Bot(TEST_TOKEN, session=slow), CONFIG)
        await slow.none_held(again, "SendMessage")
    assert await left(sessionmaker) == ["money"]


async def test_a_database_that_refuses_the_message_does_not_hold_it_back(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def broken(*_args: object) -> None:
        raise OperationalError("COMMIT", {}, Exception("disk I/O error"))

    bot, telegram = flaky()
    with monkeypatch.context() as patch:
        patch.setattr(Uow, "commit", broken)
        await say(sessionmaker, bot, "money")
    assert texts(telegram) == ["money"] and await left(sessionmaker) == []


async def test_a_database_that_refuses_to_forget_it_stops_nothing(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch, later: Clock
) -> None:
    """The admins have it, the row stays: it comes twice rather than never."""

    async def broken(*_args: object) -> None:
        raise OperationalError("DELETE", {}, Exception("database is locked"))

    bot, telegram = flaky()
    with monkeypatch.context() as patch:
        patch.setattr(AdminAlertRepo, "remove", broken)
        await say(sessionmaker, bot, "money")
    assert await left(sessionmaker) == ["money"]
    later(MINUTE * 5)
    await job(sessionmaker, bot)
    assert texts(telegram) == ["money", "money"] and await left(sessionmaker) == []
