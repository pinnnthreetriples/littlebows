"""A repeating broadcast when the bot breaks on one person: the others get it, everyone who got it
is remembered, the numbers add up, and no database connection waits for Telegram."""

from datetime import timedelta
from typing import Any

import pytest
from aiogram import Bot
from aiogram.methods import DeleteMessage
from sqlalchemy import select

from shop_bot.db.models.repeat import RepeatDelivery
from shop_bot.repos.uow import Uow
from shop_bot.services import broadcast as pacing
from shop_bot.services.lifetime import utc_now
from shop_bot.services.repeat import runner
from tests.flaky_telegram import flaky, lost, server, wait
from tests.handlers.harness import TEST_TOKEN
from tests.slow_telegram import SlowTelegram
from tests.unit.repeat_helpers import (
    calls,
    deleted,
    make,
    make_due,
    row,
    sent_ids,
    switch_on,
    texts_to,
    tick,
    users,
)

PEOPLE = {101: "ru", 102: "de", 103: "ru", 104: "ru", 105: "ru"}
BROKEN = 102  # the only German: the content and the keyboard know the language, not the person
OTHERS = {101, 103, 104, 105}


@pytest.fixture(autouse=True)
def fast(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(pacing, "SEND_DELAY", 0.0)
    runner.RUNNING.clear()


def _bug(*_args: Any) -> None:
    raise RuntimeError("a bug")


def _break(monkeypatch: pytest.MonkeyPatch, place: str) -> None:
    if place == "content":
        real = runner.texts.content_for
        monkeypatch.setattr(
            runner.texts,
            "content_for",
            lambda message, lang: _bug() if lang == "de" else real(message, lang),
        )
    elif place == "keyboard":
        markup = runner.link_buttons.markup
        monkeypatch.setattr(
            runner.link_buttons,
            "markup",
            lambda buttons, url, lang=None: _bug() if lang == "de" else markup(buttons, url, lang),
        )
    else:
        pin = runner.SLOTS.pin

        async def bad_pin(chat_id: int, message_id: int, on: bool = True) -> None:
            if chat_id == BROKEN:
                _bug()
            await pin(chat_id, message_id, on)

        monkeypatch.setattr(runner.SLOTS, "pin", bad_pin)


async def _with_button(sessionmaker) -> int:
    await users(sessionmaker, PEOPLE)
    bid = await make(sessionmaker, "Всем", interval_minutes=60)
    async with sessionmaker() as session:
        (message,) = await Uow(session).repeat.messages(bid)
        message.buttons = [{"preset": "main"}]  # a press reaches the bot: the message is pinned
        await session.commit()
    return bid


async def _remembered(sessionmaker) -> dict[int, int]:
    async with sessionmaker() as session:
        return {r.user_id: r.message_id for r in await session.scalars(select(RepeatDelivery))}


@pytest.mark.parametrize("place", ["content", "keyboard", "pin"])
async def test_the_others_get_it_and_are_remembered(sessionmaker, monkeypatch, place) -> None:
    bid = await _with_button(sessionmaker)
    _break(monkeypatch, place)
    bot, _ = flaky()
    report = await runner.run(sessionmaker, bot, bid, None, 0)
    assert (report.delivered, report.blocked, report.failed) == (4, [], 1)
    saved = await _remembered(sessionmaker)
    assert {user_id: saved[user_id] for user_id in OTHERS} == {
        user_id: sent_ids(bot, user_id)[0] for user_id in OTHERS
    }
    # Sent before the bot broke: remembered too, so the next send deletes it.
    got = {BROKEN: sent_ids(bot, BROKEN)[0]} if place == "pin" else {}
    assert saved == {u: saved[u] for u in OTHERS} | got
    assert all(len(texts_to(bot, user_id)) == 1 for user_id in {*OTHERS, *got})
    counted = await row(sessionmaker, bid)
    assert counted.delivered + counted.blocked + counted.failed == len(PEOPLE)


async def test_no_connection_is_held_while_telegram_answers(sessionmaker, engine) -> None:
    bid = await _with_button(sessionmaker)
    telegram = SlowTelegram(engine)
    slow = Bot(TEST_TOKEN, session=telegram)
    report = await telegram.none_held(runner.run(sessionmaker, slow, bid, None, 0))
    assert report.delivered == 5
    await telegram.none_held(runner.run(sessionmaker, slow, bid, None, 0), "DeleteMessage")
    assert len(calls(slow, DeleteMessage)) == 5


@pytest.mark.parametrize("failure", [lost, server, wait])
async def test_the_previous_message_goes_although_the_first_try_was_lost(
    sessionmaker, failure
) -> None:
    await users(sessionmaker, {101: "ru"})
    bid = await make(sessionmaker, "Акция")
    await switch_on(sessionmaker, bid)
    bot, telegram = flaky()
    await tick(sessionmaker, bot)
    first = sent_ids(bot, 101)[0]
    await make_due(sessionmaker, bid, utc_now() - timedelta(seconds=1))
    telegram.fail("Delete", failure, times=1)
    await tick(sessionmaker, bot)
    assert telegram.failed == [101] and deleted(bot, 101) == [first]
