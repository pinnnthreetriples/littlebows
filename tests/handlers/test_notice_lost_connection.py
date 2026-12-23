"""A short loss of the connection to Telegram ends neither a notification's timer nor, when
Telegram asks to wait, the notification itself; a real refusal still ends the timer."""

import asyncio
import logging
from datetime import timedelta

import pytest
from aiogram import Bot
from aiogram.exceptions import (
    TelegramBadRequest,
    TelegramEntityTooLarge,
    TelegramForbiddenError,
    TelegramRetryAfter,
)
from sqlalchemy import func, select

from shop_bot.db.models.notices import AutoNotice, NoticeSend
from shop_bot.db.models.shop import PromoCode
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from shop_bot.services.notices import ticker
from shop_bot.services.notices.delivery import deliver, refresh_timers
from tests.flaky_telegram import FlakyTelegram, flaky, lost, server
from tests.handlers.harness import ADMIN_ID, USER_ID
from tests.handlers.test_notice_ticker import _second
from tests.handlers.test_notices import _edits, _joined, _rule, _send_row, _sends, _tick

PEOPLE = (USER_ID, 2001, 2002)


@pytest.fixture(autouse=True)
def nothing_failed_before(monkeypatch) -> None:
    monkeypatch.setattr(ticker, "_broken", {})
    monkeypatch.setattr(ticker, "_lost", {}, raising=False)


async def _timers(sessionmaker, config, people=PEOPLE, **rule) -> tuple[Bot, FlakyTelegram]:
    await _rule(sessionmaker, **rule)
    for user_id in people:
        await _joined(sessionmaker, 31, user_id)
    bot, telegram = flaky()
    await _tick(sessionmaker, bot, config)
    return bot, telegram


async def _statuses(sessionmaker) -> list[str]:
    async with sessionmaker() as session:
        return list(await session.scalars(select(NoticeSend.status).order_by(NoticeSend.id)))


async def test_the_timer_goes_on_after_a_lost_connection_and_a_server_error(
    sessionmaker, config
) -> None:
    bot, telegram = await _timers(sessionmaker, config, [USER_ID])
    at = utc_now() + timedelta(seconds=3)
    for failure in (lost, server):
        telegram.fail("Edit", failure)
        await _second(sessionmaker, bot, at)
        row = await _send_row(sessionmaker)
        assert (row.status, row.shown == "gone") == ("live", False)
        at += timedelta(seconds=10)
    telegram.failure = None
    await _second(sessionmaker, bot, at)
    assert telegram.failed == [USER_ID, USER_ID] and len(_edits(bot)) == 1
    await _second(sessionmaker, bot, at + timedelta(seconds=1))
    assert len(_edits(bot)) == 2  # every second again


@pytest.mark.parametrize(
    "refusal",
    [
        lambda method: TelegramForbiddenError(method, "bot was blocked by the user"),
        lambda method: TelegramBadRequest(method, "message to edit not found"),
        lambda method: TelegramEntityTooLarge(method, "Request Entity Too Large"),
    ],
)
async def test_a_refusal_ends_the_timer(sessionmaker, config, refusal) -> None:
    bot, telegram = await _timers(sessionmaker, config, [USER_ID])
    telegram.fail("Edit", refusal)
    await _second(sessionmaker, bot, utc_now() + timedelta(seconds=3))
    row = await _send_row(sessionmaker)
    assert (row.status, row.shown) == ("done", "gone")


async def test_a_dead_telegram_is_asked_little_and_logged_once(
    sessionmaker, config, caplog
) -> None:
    bot, telegram = await _timers(sessionmaker, config)
    telegram.fail("Edit", lost)
    caplog.clear()
    start = utc_now() + timedelta(seconds=3)
    pauses = [await _second(sessionmaker, bot, start + timedelta(seconds=n)) for n in range(10)]
    assert sorted(telegram.failed) == sorted(PEOPLE)  # once each, not ten times
    assert pauses[0] == 10.0  # so `run_ticker` asks about no other timers meanwhile
    assert len([r for r in caplog.records if r.levelno >= logging.INFO]) == 1
    assert await _statuses(sessionmaker) == ["live"] * 3


async def test_one_unanswered_edit_does_not_hold_up_the_others(sessionmaker, config) -> None:
    bot, telegram = await _timers(sessionmaker, config)
    telegram.fail("Edit", server, times=1)
    start = utc_now() + timedelta(seconds=3)
    assert await _second(sessionmaker, bot, start) == 0.0
    await _second(sessionmaker, bot, start + timedelta(seconds=1))
    assert len(_edits(bot)) == 4 and len(telegram.failed) == 1


async def test_pauses_in_a_row_are_logged_once(sessionmaker, monkeypatch, caplog) -> None:
    pauses, enough = [], asyncio.Event()

    async def dead(_uow, _bot, _now) -> float:
        pauses.append(1)
        if len(pauses) == 3:
            enough.set()
        return 0.01

    monkeypatch.setattr(ticker, "tick_second", dead)
    task = asyncio.create_task(ticker.run_ticker(flaky()[0], sessionmaker))
    await asyncio.wait_for(enough.wait(), timeout=10)
    task.cancel()
    await asyncio.gather(task, return_exceptions=True)
    assert len([r for r in caplog.records if "pause for" in r.message]) == 1


async def test_the_minute_job_asks_a_dead_telegram_once_and_goes_on_later(
    sessionmaker, config, caplog
) -> None:
    bot, telegram = await _timers(sessionmaker, config, fast_first=0, fast_last=0)
    telegram.fail("Edit", lost)
    now = utc_now() + timedelta(hours=1)
    for minute in range(2):
        async with sessionmaker() as session:
            await refresh_timers(Uow(session), bot, now + timedelta(minutes=minute))
    assert len(telegram.failed) == len(set(telegram.failed)) == 2  # the next one goes first
    assert not [r for r in caplog.records if r.levelno >= logging.WARNING]
    telegram.failure = None
    async with sessionmaker() as session:
        await refresh_timers(Uow(session), bot, now + timedelta(minutes=2))
    assert len(_edits(bot)) == 3 and await _statuses(sessionmaker) == ["live"] * 3


def _flood(method) -> TelegramRetryAfter:
    return TelegramRetryAfter(method, "flood", retry_after=7)


async def test_a_notification_told_to_wait_goes_out_on_the_next_tick(sessionmaker, config) -> None:
    await _rule(sessionmaker)
    for user_id in PEOPLE:
        await _joined(sessionmaker, 31, user_id)
    bot, telegram = flaky()
    telegram.fail("Send", _flood)
    await _tick(sessionmaker, bot, config)
    assert len(telegram.failed) == 1  # the others are not even tried
    assert await _statuses(sessionmaker) == []
    telegram.failure = None
    await _tick(sessionmaker, bot, config)
    await _tick(sessionmaker, bot, config)
    assert [len(_sends(bot, user_id)) for user_id in PEOPLE] == [1, 1, 1]
    async with sessionmaker() as session:  # the code that was never seen is not left behind
        codes = select(func.count()).where(PromoCode.owner_id.is_not(None))
        assert await session.scalar(codes) == 3


async def test_a_test_send_told_to_wait_only_says_it_failed(sessionmaker, config) -> None:
    notice_id = await _rule(sessionmaker)
    await _joined(sessionmaker, 31, ADMIN_ID)
    bot, telegram = flaky()
    telegram.fail("Send", _flood)
    async with sessionmaker() as session:
        notice = await session.get(AutoNotice, notice_id)
        assert not await deliver(Uow(session), bot, config, notice, ADMIN_ID, test=True)
