"""What Telegram would not take now, or ever: how long a saved message to the admins stays, and that
it holds up no other (services/admin_alerts.py)."""

from datetime import timedelta

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest, TelegramForbiddenError, TelegramRetryAfter
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services import admin_alerts
from tests.flaky_telegram import Failure, FlakyTelegram, flaky, lost, server
from tests.handlers.harness import TEST_TOKEN
from tests.outbox import MINUTE, job, left, pass_time, say, texts

HOUR, DAY = timedelta(hours=1), timedelta(days=1)


def blocked(method) -> TelegramForbiddenError:
    return TelegramForbiddenError(method, "bot was blocked by the user")


async def test_a_wait_is_respected_by_every_message(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    bot, telegram = flaky()
    telegram.fail("Send", lost)
    await say(sessionmaker, bot, "first")
    telegram.fail("Send", lambda method: TelegramRetryAfter(method, "flood", retry_after=600))
    await say(sessionmaker, bot, "second")
    asked = len(telegram.failed)
    telegram.failure = None
    for minutes in (2, 5, 9):
        pass_time(monkeypatch, MINUTE * minutes)
        await job(sessionmaker, bot)
    assert len(telegram.failed) == asked and telegram.calls == []
    pass_time(monkeypatch, MINUTE * 11)
    await job(sessionmaker, bot)
    assert texts(telegram) == ["first", "second"]


async def test_a_refusal_for_good_is_dropped_after_three_days(
    sessionmaker: async_sessionmaker,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    bot, telegram = flaky()
    telegram.fail("Send", blocked)
    await say(sessionmaker, bot, "money of buyer 7")
    for hours in range(2, 72, 2):
        pass_time(monkeypatch, HOUR * hours)
        await job(sessionmaker, bot)
    assert await left(sessionmaker) == ["money of buyer 7"]
    assert not [r for r in caplog.records if r.levelname == "ERROR"]
    pass_time(monkeypatch, HOUR * 74)
    await job(sessionmaker, bot)
    assert await left(sessionmaker) == []
    [error] = [r for r in caplog.records if r.levelname == "ERROR"]
    assert "money of buyer 7" in error.getMessage()


async def test_a_lost_connection_never_drops_it(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The bot was down for a week, or Telegram was: that is no refusal."""
    bot, telegram = flaky()
    telegram.fail("Send", lost)
    await say(sessionmaker, bot, "money")
    pass_time(monkeypatch, DAY * 7)
    await job(sessionmaker, bot)
    assert await left(sessionmaker) == ["money"]
    telegram.failure = None
    pass_time(monkeypatch, DAY * 8)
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
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch, failure: Failure
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        for text in [*(f"bad {n}" for n in range(admin_alerts.PER_TICK + 1)), "good"]:
            await admin_alerts.keep(uow, text)
        await uow.commit()
    telegram = OneFails(failure)
    bot = Bot(TEST_TOKEN, session=telegram)
    for tick in range(10, 20):  # the job's ticks, half a minute apart
        pass_time(monkeypatch, MINUTE * tick / 2)
        await job(sessionmaker, bot)
    assert texts(telegram) == ["good"]
    assert len(await left(sessionmaker)) == admin_alerts.PER_TICK + 1


async def test_a_row_the_bot_breaks_on_holds_no_other(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        broken = await admin_alerts.keep(uow, "broken")
        broken.buttons = [[{"no_such_field": 1}]]
        await admin_alerts.keep(uow, "good")
        await uow.commit()
    bot, telegram = flaky()
    pass_time(monkeypatch, MINUTE * 5)
    await job(sessionmaker, bot)
    assert texts(telegram) == ["good"] and await left(sessionmaker) == ["broken"]
