"""Notification timers that move every second: when, how many at once, and Telegram's limits."""

import asyncio
from datetime import timedelta

import pytest
from aiogram.exceptions import TelegramForbiddenError, TelegramRetryAfter
from aiogram.methods import EditMessageText
from sqlalchemy import update

from shop_bot.db.models.notices import NoticeSend
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from shop_bot.services.live_screen import SLOTS
from shop_bot.services.notices import ticker
from shop_bot.services.notices.delivery import refresh_timers
from tests.handlers.harness import USER_ID, RecordingSession
from tests.handlers.harness_calls import as_plain
from tests.handlers.test_notices import _edits, _joined, _rule, _send_row, _tick


async def _second(sessionmaker, bot, at) -> float:
    async with sessionmaker() as session:
        return await ticker.tick_second(Uow(session), bot, at)


async def _delivered(sessionmaker, bot, config, **rule) -> NoticeSend:
    await _rule(sessionmaker, **rule)
    await _joined(sessionmaker, 31)
    await _tick(sessionmaker, bot, config)
    return await _send_row(sessionmaker)


async def _move(sessionmaker, **values) -> None:
    async with sessionmaker() as session:
        await session.execute(update(NoticeSend).values(**values))
        await session.commit()


async def test_seconds_tick_right_after_arrival(sessionmaker, bot, config) -> None:
    row = await _delivered(sessionmaker, bot, config)
    assert row.expires_at is not None
    start = row.expires_at - timedelta(hours=24)
    await _second(sessionmaker, bot, start + timedelta(seconds=2))
    assert "Сгорит через: 23:59:58" in as_plain(_edits(bot)[-1]).text
    await _second(sessionmaker, bot, start + timedelta(seconds=2))
    assert len(_edits(bot)) == 1  # the same second shows nothing new
    await _second(sessionmaker, bot, start + timedelta(seconds=3))
    assert "Сгорит через: 23:59:57" in as_plain(_edits(bot)[-1]).text
    await _second(sessionmaker, bot, start + timedelta(minutes=30))
    assert len(_edits(bot)) == 2  # past the fast stretch: the minute job's turn
    async with sessionmaker() as session:
        await refresh_timers(Uow(session), bot, start + timedelta(minutes=30))
    assert "Сгорит через: 23:30:00" in as_plain(_edits(bot)[-1]).text


async def test_last_seconds_and_the_burn(sessionmaker, bot, config) -> None:
    row = await _delivered(sessionmaker, bot, config)
    now = utc_now()
    await _move(
        sessionmaker, sent_at=now - timedelta(hours=23), expires_at=now + timedelta(seconds=5)
    )
    async with sessionmaker() as session:
        await refresh_timers(Uow(session), bot, now)
    assert _edits(bot) == []  # the ticker's stretch
    await _second(sessionmaker, bot, now)
    assert "Сгорит через: 00:00:05" in as_plain(_edits(bot)[-1]).text
    await _second(sessionmaker, bot, now + timedelta(seconds=5))
    assert "⌛️ Срок промокода истёк." in as_plain(_edits(bot)[-1]).text
    done = await _send_row(sessionmaker)
    assert done.status == "done" and done.shown == "expired"
    assert row.message_id is not None and not await SLOTS.pinned(USER_ID, row.message_id)


async def test_telegram_asks_to_wait(sessionmaker, bot, config, monkeypatch) -> None:
    row = await _delivered(sessionmaker, bot, config)
    assert isinstance(bot.session, RecordingSession)
    original = bot.session.make_request

    async def slow_down(bot_, method, timeout=None):
        if isinstance(method, EditMessageText):
            raise TelegramRetryAfter(method=method, message="flood", retry_after=7)
        return await original(bot_, method, timeout)

    monkeypatch.setattr(bot.session, "make_request", slow_down)
    assert await _second(sessionmaker, bot, utc_now() + timedelta(seconds=3)) == 7.0
    assert (await _send_row(sessionmaker)).shown == row.shown  # tried again later
    async with sessionmaker() as session:
        await refresh_timers(Uow(session), bot, utc_now() + timedelta(hours=2))
    assert (await _send_row(sessionmaker)).status == "live"


async def test_blocked_chat_stops_its_timer(sessionmaker, bot, config, monkeypatch) -> None:
    await _delivered(sessionmaker, bot, config)
    assert isinstance(bot.session, RecordingSession)

    async def blocked(bot_, method, timeout=None):
        raise TelegramForbiddenError(method=method, message="blocked")

    monkeypatch.setattr(bot.session, "make_request", blocked)
    await _second(sessionmaker, bot, utc_now() + timedelta(seconds=3))
    row = await _send_row(sessionmaker)
    assert row.status == "done" and row.shown == "gone"


async def test_at_most_per_second(sessionmaker, bot, config, monkeypatch) -> None:
    monkeypatch.setattr(ticker, "PER_SECOND", 2)
    await _rule(sessionmaker)
    for user_id in (USER_ID, 2001, 2002):
        await _joined(sessionmaker, 31, user_id)
    await _tick(sessionmaker, bot, config)
    # One moment for both calls: two clock reads could fall in different seconds, and then
    # every timer has a new value to show.
    at = utc_now() + timedelta(seconds=3)
    await _second(sessionmaker, bot, at)
    assert len(_edits(bot)) == 2
    await _second(sessionmaker, bot, at)
    assert len(_edits(bot)) == 3  # the one left out goes first next second


async def test_ticker_survives_a_failing_second(sessionmaker, bot, monkeypatch) -> None:
    calls: list[int] = []
    second_done = asyncio.Event()

    async def fake(_uow, _bot, _now) -> float:
        calls.append(1)
        if len(calls) == 1:
            raise RuntimeError("database is locked")
        second_done.set()
        return 0.01

    monkeypatch.setattr(ticker, "tick_second", fake)
    task = asyncio.create_task(ticker.run_ticker(bot, sessionmaker))
    try:
        await asyncio.wait_for(second_done.wait(), timeout=5)
    finally:
        task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert len(calls) >= 2
