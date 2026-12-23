"""A timer the bot breaks on stops neither the others' seconds nor the log, and no database
connection is held while Telegram takes the edits."""

import logging
from datetime import timedelta

import pytest
from aiogram import Bot
from sqlalchemy import select

from shop_bot.db.models.notices import NoticeSend
from shop_bot.services.lifetime import utc_now
from shop_bot.services.live_screen import SLOTS
from shop_bot.services.notices import ticker
from tests.handlers.harness import TEST_TOKEN, USER_ID
from tests.handlers.test_notice_ticker import _move, _second
from tests.handlers.test_notices import _edits, _joined, _rule, _tick
from tests.slow_telegram import SlowTelegram

NO_SCREEN, NO_EDIT, HEALTHY = USER_ID, 2001, 2002


@pytest.fixture(autouse=True)
def nothing_broke_before(monkeypatch) -> None:
    monkeypatch.setattr(ticker, "_broken", {}, raising=False)


@pytest.fixture
async def timers(sessionmaker, bot, config) -> None:
    await _rule(sessionmaker)
    for user_id in (NO_SCREEN, NO_EDIT, HEALTHY):
        await _joined(sessionmaker, 31, user_id)
    await _tick(sessionmaker, bot, config)


@pytest.fixture
def bugs(monkeypatch) -> set[int]:
    """The users whose timers break: NO_SCREEN's while drawn, NO_EDIT's while edited."""
    broken = {NO_SCREEN, NO_EDIT}
    render, edit = ticker.render, ticker.edit_notice

    async def bad_render(uow, notice, promo, shown, user_id):
        if user_id == NO_SCREEN and user_id in broken:
            raise RuntimeError("no screen")
        return await render(uow, notice, promo, shown, user_id)

    async def bad_edit(bot, row, screen):
        if row.user_id == NO_EDIT and row.user_id in broken:
            raise RuntimeError("no edit")
        return await edit(bot, row, screen)

    monkeypatch.setattr(ticker, "render", bad_render)
    monkeypatch.setattr(ticker, "edit_notice", bad_edit)
    return broken


def _edited(bot: Bot, user_id: int) -> int:
    return len([edit for edit in _edits(bot) if edit.chat_id == user_id])


def _errors(caplog) -> list[str]:
    return [str(r.exc_info[1]) for r in caplog.records if r.levelno >= logging.ERROR]


async def _rows(sessionmaker) -> dict[int, NoticeSend]:
    async with sessionmaker() as session:
        return {row.user_id: row for row in await session.scalars(select(NoticeSend))}


async def test_the_healthy_one_moves_and_each_broken_one_is_logged_once(
    sessionmaker, bot, timers, bugs, caplog
) -> None:
    start = utc_now() + timedelta(seconds=3)
    for second in range(10):
        await _second(sessionmaker, bot, start + timedelta(seconds=second))
    assert _edited(bot, HEALTHY) == 10
    assert sorted(_errors(caplog)) == ["no edit", "no screen"]
    rows = await _rows(sessionmaker)
    assert rows[HEALTHY].touched_at == start + timedelta(seconds=9)
    assert {row.status for row in rows.values()} == {"live"}


async def test_a_broken_one_is_tried_again_and_works_once_it_is_mended(
    sessionmaker, bot, timers, bugs, caplog
) -> None:
    start = utc_now() + timedelta(seconds=3)
    await _second(sessionmaker, bot, start)
    again = start + ticker.BROKEN_REST
    await _second(sessionmaker, bot, again)  # still broken: no second record
    assert len(_errors(caplog)) == 2
    bugs.clear()
    await _second(sessionmaker, bot, again + ticker.BROKEN_REST)
    assert _edited(bot, NO_SCREEN) == _edited(bot, NO_EDIT) == 1
    bugs.add(NO_SCREEN)
    await _second(sessionmaker, bot, again + ticker.BROKEN_REST + timedelta(seconds=1))
    assert _errors(caplog)[2:] == ["no screen"]  # a new failure is news again


async def test_a_timer_that_cannot_be_settled_leaves_the_others_settled(
    sessionmaker, bot, timers, monkeypatch, caplog
) -> None:
    now = utc_now()
    await _move(sessionmaker, sent_at=now - timedelta(hours=23), expires_at=now)
    pin = SLOTS.pin

    async def bad_pin(chat_id, message_id, on=True):
        if chat_id == NO_SCREEN:
            raise RuntimeError("no pin")
        await pin(chat_id, message_id, on)

    monkeypatch.setattr(SLOTS, "pin", bad_pin)
    await _second(sessionmaker, bot, now)
    assert _errors(caplog) == ["no pin"]
    rows = await _rows(sessionmaker)
    assert {(row.status, row.shown) for row in rows.values()} == {("done", "expired")}


async def test_no_connection_is_held_during_the_edits(sessionmaker, engine, timers) -> None:
    telegram = SlowTelegram(engine)
    slow = Bot(TEST_TOKEN, session=telegram)
    await telegram.none_held(
        _second(sessionmaker, slow, utc_now() + timedelta(seconds=3)), "EditMessageText"
    )
    assert len(_edits(slow)) == 3
