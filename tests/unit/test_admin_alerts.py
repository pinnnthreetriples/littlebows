"""The messages to the admins that are saved before they are sent (services/admin_alerts.py)."""

import asyncio
from collections.abc import Callable
from datetime import timedelta
from functools import partial

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest, TelegramForbiddenError, TelegramRetryAfter
from aiogram.types import InlineKeyboardMarkup
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from shop_bot.config import Settings
from shop_bot.keyboards.builder import cb
from shop_bot.repos.admin_alerts import AdminAlertRepo
from shop_bot.repos.uow import Uow
from shop_bot.services import admin_alerts, jobs
from tests.flaky_telegram import Failure, FlakyTelegram, flaky, lost, server, wait
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN
from tests.outbox import MINUTE, left, pass_time, told
from tests.slow_telegram import SlowTelegram

HELPER = 43
CONFIG = Settings(bot_token=TEST_TOKEN, admin_ids=(ADMIN_ID, HELPER))
HOUR, DAY = timedelta(hours=1), timedelta(days=1)
Clock = Callable[[timedelta], None]


@pytest.fixture
def later(monkeypatch: pytest.MonkeyPatch) -> Clock:
    """`later(MINUTE)`: a minute has passed since the test's start."""
    return partial(pass_time, monkeypatch)


def blocked(method) -> TelegramForbiddenError:
    return TelegramForbiddenError(method, "bot was blocked by the user")


def texts(telegram: FlakyTelegram, chat_id: int = ADMIN_ID) -> list[str]:
    return [message.text for message in told(telegram, chat_id)]


async def say(maker: async_sessionmaker, bot: Bot, text: str, **kw) -> None:
    async with maker() as session:
        await admin_alerts.tell(Uow(session), bot, CONFIG, text, **kw)


async def job(maker: async_sessionmaker, bot: Bot) -> None:
    async with maker() as session:
        await admin_alerts.send_left(Uow(session), bot, CONFIG)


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


async def test_a_wait_is_respected_by_every_message(
    sessionmaker: async_sessionmaker, later: Clock
) -> None:
    bot, telegram = flaky()
    telegram.fail("Send", lost)
    await say(sessionmaker, bot, "first")
    telegram.fail("Send", lambda method: TelegramRetryAfter(method, "flood", retry_after=600))
    await say(sessionmaker, bot, "second")
    asked = len(telegram.failed)
    telegram.failure = None
    for minutes in (2, 5, 9):
        later(MINUTE * minutes)
        await job(sessionmaker, bot)
    assert len(telegram.failed) == asked and telegram.calls == []
    later(MINUTE * 11)
    await job(sessionmaker, bot)
    assert texts(telegram) == ["first", "second"]


async def test_a_refusal_for_good_is_dropped_after_three_days(
    sessionmaker: async_sessionmaker, later: Clock, caplog: pytest.LogCaptureFixture
) -> None:
    bot, telegram = flaky()
    telegram.fail("Send", blocked)
    await say(sessionmaker, bot, "money of buyer 7")
    for hours in range(2, 72, 2):
        later(HOUR * hours)
        await job(sessionmaker, bot)
    assert await left(sessionmaker) == ["money of buyer 7"]
    assert not [r for r in caplog.records if r.levelname == "ERROR"]
    later(HOUR * 74)
    await job(sessionmaker, bot)
    assert await left(sessionmaker) == []
    [error] = [r for r in caplog.records if r.levelname == "ERROR"]
    assert "money of buyer 7" in error.getMessage()


async def test_a_lost_connection_never_drops_it(
    sessionmaker: async_sessionmaker, later: Clock
) -> None:
    """The bot was down for a week, or Telegram was: that is no refusal."""
    bot, telegram = flaky()
    telegram.fail("Send", lost)
    await say(sessionmaker, bot, "money")
    later(DAY * 7)
    await job(sessionmaker, bot)
    assert await left(sessionmaker) == ["money"]
    telegram.failure = None
    later(DAY * 8)
    await job(sessionmaker, bot)
    assert texts(telegram) == ["money"]


class OneFails(FlakyTelegram):
    """Telegram that fails only the messages with «bad» in their text."""

    def __init__(self, failure: Failure) -> None:
        super().__init__()
        self.prefix, self.reason = "Send", failure

    async def make_request(self, bot, method, timeout=None):
        self.failure = self.reason if "bad" in str(getattr(method, "text", "")) else None
        return await super().make_request(bot, method, timeout)


def too_long(method) -> TelegramBadRequest:
    return TelegramBadRequest(method, "message is too long")


@pytest.mark.parametrize("failure", [too_long, server])
async def test_one_that_cannot_be_sent_holds_no_other(
    sessionmaker: async_sessionmaker, later: Clock, failure: Failure
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        for text in [*(f"bad {n}" for n in range(admin_alerts.PER_TICK + 1)), "good"]:
            await admin_alerts.keep(uow, text)
        await uow.commit()
    telegram = OneFails(failure)
    bot = Bot(TEST_TOKEN, session=telegram)
    for tick in range(10, 20):  # the job's ticks, half a minute apart
        later(MINUTE * tick / 2)
        await job(sessionmaker, bot)
    assert texts(telegram) == ["good"]
    assert len(await left(sessionmaker)) == admin_alerts.PER_TICK + 1


async def test_a_row_the_bot_breaks_on_holds_no_other(
    sessionmaker: async_sessionmaker, later: Clock
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        broken = await admin_alerts.keep(uow, "broken")
        broken.buttons = [[{"no_such_field": 1}]]
        await admin_alerts.keep(uow, "good")
        await uow.commit()
    bot, telegram = flaky()
    later(MINUTE * 5)
    await job(sessionmaker, bot)
    assert texts(telegram) == ["good"] and await left(sessionmaker) == ["broken"]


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
