"""Repeating broadcasts at work: errors, flood control, send now, languages and media."""

from collections.abc import AsyncIterator
from datetime import datetime, timedelta

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest, TelegramForbiddenError, TelegramRetryAfter
from aiogram.methods import SendMessage, SendPhoto, SendRichMessage
from sqlalchemy import select

from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services import broadcast as pacing
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now
from shop_bot.services.repeat import runner
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, RecordingSession
from tests.unit.repeat_helpers import (
    CONFIG,
    calls,
    make,
    make_due,
    row,
    slots,
    switch_on,
    text,
    texts_to,
    tick,
    users,
)

ONE, TWO, THREE = 101, 102, 103


@pytest.fixture(autouse=True)
def fast(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(pacing, "SEND_DELAY", 0.0)
    runner.RUNNING.clear()


@pytest.fixture
async def bot() -> AsyncIterator[Bot]:
    bot = Bot(TEST_TOKEN, session=RecordingSession())
    yield bot
    await bot.session.close()


def _refuse(bot: Bot, monkeypatch: pytest.MonkeyPatch, errors: dict[int, Exception]) -> list[int]:
    """Telegram refuses a send to these people with these errors; returns the refused chats."""
    assert isinstance(bot.session, RecordingSession)
    original, refused = bot.session.make_request, []

    async def make_request(bot_: Bot, method, timeout=None):
        if (
            isinstance(method, SendMessage | SendRichMessage | SendPhoto)
            and method.chat_id in errors
        ):
            refused.append(int(method.chat_id))
            raise errors[int(method.chat_id)]
        return await original(bot_, method, timeout)

    monkeypatch.setattr(bot.session, "make_request", make_request)
    return refused


async def test_one_failing_person_never_stops_the_run(sessionmaker, bot, monkeypatch) -> None:
    await users(sessionmaker, {ONE: "ru", TWO: "ru", THREE: "ru", 104: "ru"})
    method = SendMessage(chat_id=0, text="")
    refused = _refuse(
        bot,
        monkeypatch,
        {
            ONE: TelegramBadRequest(method=method, message="chat not found"),
            TWO: TelegramForbiddenError(method=method, message="bot was blocked by the user"),
            THREE: RuntimeError("something odd"),
        },
    )
    bid = await make(sessionmaker, "Всем", interval_minutes=60)
    await switch_on(sessionmaker, bid)
    await tick(sessionmaker, bot)
    assert texts_to(bot, 104) == ["Всем"]
    broadcast = await row(sessionmaker, bid)
    assert (broadcast.delivered, broadcast.blocked, broadcast.failed) == (1, 1, 2)
    async with sessionmaker() as session:
        blocked = {u.id for u in await session.scalars(select(User).where(User.blocked))}
    assert blocked == {TWO}
    # The person who blocked the bot is skipped from now on.
    await make_due(sessionmaker, bid, utc_now() - timedelta(seconds=1))
    await tick(sessionmaker, bot)
    assert refused.count(TWO) == 1  # asked once; never again


async def test_flood_control_is_waited_out(sessionmaker, bot, monkeypatch) -> None:
    await users(sessionmaker, {ONE: "ru"})
    assert isinstance(bot.session, RecordingSession)
    original, waits = bot.session.make_request, []

    async def flood(bot_: Bot, method, timeout=None):
        if isinstance(method, SendMessage | SendRichMessage) and not waits:
            waits.append(1)
            raise TelegramRetryAfter(method=method, message="flood", retry_after=0)
        return await original(bot_, method, timeout)

    monkeypatch.setattr(bot.session, "make_request", flood)
    bid = await make(sessionmaker, "Подождём")
    await switch_on(sessionmaker, bid)
    await tick(sessionmaker, bot)
    assert texts_to(bot, ONE) == ["Подождём"] and waits == [1]


async def test_send_now_does_not_move_the_schedule_and_takes_the_turn(sessionmaker, bot) -> None:
    await users(sessionmaker, {ONE: "ru"})
    bid = await make(sessionmaker, "Первое", "Второе", interval_minutes=60, delete_previous=False)
    await switch_on(sessionmaker, bid)
    await tick(sessionmaker, bot)  # «Первое»
    planned = (await slots(sessionmaker, bid))[""].next_run_at
    async with sessionmaker() as session:
        uow = Uow(session)
        broadcast = await uow.repeat.get(bid)
        assert broadcast is not None
        await runner.send_now(uow, bot, sessionmaker, broadcast)
        await uow.commit()
    await runner.drain()
    assert texts_to(bot, ONE) == ["Первое", "Второе"]
    assert (await slots(sessionmaker, bid))[""].next_run_at == planned
    await make_due(sessionmaker, bid, utc_now() - timedelta(seconds=1))
    await tick(sessionmaker, bot)
    assert texts_to(bot, ONE) == ["Первое", "Второе", "Первое"]  # the turn went on


async def test_send_now_refuses_while_a_run_is_going(sessionmaker, bot) -> None:
    bid = await make(sessionmaker, "Занято")
    runner.RUNNING.add((bid, 7))
    async with sessionmaker() as session:
        uow = Uow(session)
        broadcast = await uow.repeat.get(bid)
        assert broadcast is not None
        with pytest.raises(Notice, match="отправляется"):
            await runner.send_now(uow, bot, sessionmaker, broadcast)


async def test_each_person_gets_the_message_in_their_language_with_link_buttons(
    sessionmaker, bot
) -> None:
    await users(sessionmaker, {ONE: "de", TWO: None, THREE: "fr"})
    bid = await make(sessionmaker, "Привет")
    async with sessionmaker() as session:
        (message,) = await Uow(session).repeat.messages(bid)
        message.variants = {"de": text("Hallo"), "en": text("Hello")}
        message.buttons = [{"text": "Скидка", "url": "https://example.com/sale"}]
        await session.commit()
    await switch_on(sessionmaker, bid)
    await tick(sessionmaker, bot)
    assert texts_to(bot, ONE) == ["Hallo"] and texts_to(bot, TWO) == ["Привет"]
    assert texts_to(bot, THREE) == ["Hello"]  # no French: English
    markup = calls(bot, SendMessage | SendRichMessage)[0].reply_markup
    assert markup is not None and markup.inline_keyboard[0][0].url == "https://example.com/sale"


async def test_photos_and_videos_are_sent_from_the_stored_file_not_a_chat_message(
    sessionmaker, bot
) -> None:
    await users(sessionmaker, {ONE: "ru"})
    photo = text("Подпись", kind="photo", file_id="FILE-1")
    video = text("Ролик", kind="video", file_id="FILE-2")
    bid = await make(sessionmaker, photo, video, delete_previous=False)
    await switch_on(sessionmaker, bid)
    for _ in range(2):
        await tick(sessionmaker, bot)
        await make_due(sessionmaker, bid, utc_now() - timedelta(seconds=1))
    assert [type(c).__name__ for c in bot.session.calls if "Send" in type(c).__name__] == [
        "SendPhoto",
        "SendVideo",
    ]
    assert calls(bot, SendPhoto)[0].photo == "FILE-1"
    assert "CopyMessage" not in {type(c).__name__ for c in bot.session.calls}
    assert texts_to(bot, ONE) == ["Подпись", "Ролик"]


async def test_admins_are_told_when_the_last_day_is_over(sessionmaker, bot) -> None:
    await users(sessionmaker, {ONE: "ru"})
    today = datetime.now(CONFIG.tz).date()
    bid = await make(sessionmaker, "Закончилась", interval_minutes=60)
    await switch_on(sessionmaker, bid)
    async with sessionmaker() as session:
        broadcast = await Uow(session).repeat.get(bid)
        assert broadcast is not None
        broadcast.until_date = today - timedelta(days=1)
        await session.commit()
    await make_due(sessionmaker, bid, utc_now() - timedelta(minutes=1))
    assert await tick(sessionmaker, bot) == 0
    assert texts_to(bot, ONE) == []
    assert not (await row(sessionmaker, bid)).enabled
    assert any("Закончилась" in t for t in texts_to(bot, ADMIN_ID))
    assert all(s.next_run_at is None for s in (await slots(sessionmaker, bid)).values())


async def test_a_lost_word_about_the_last_day_stops_neither_the_others_nor_the_sends(
    sessionmaker, bot, monkeypatch
) -> None:
    await users(sessionmaker, {ONE: "ru"})
    going = await make(sessionmaker, "Идёт", interval_minutes=60)
    await switch_on(sessionmaker, going)
    told = []

    async def expire(*_args) -> list[str]:
        return ["Первая", "Вторая"]

    async def to_admins(_uow, _bot, _config, text: str) -> bool:
        told.append(text)
        if "Первая" in text:
            raise RuntimeError("a bug")
        return True

    monkeypatch.setattr(runner.manage, "expire", expire)
    monkeypatch.setattr(runner, "to_admins", to_admins)
    assert await tick(sessionmaker, bot) == 1
    assert len(told) == 2 and texts_to(bot, ONE) == ["Идёт"]
