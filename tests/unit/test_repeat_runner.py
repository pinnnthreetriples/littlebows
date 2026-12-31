"""Repeating broadcasts at work: who gets what and when, restarts, downtime, errors."""

from collections.abc import AsyncIterator
from datetime import timedelta

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import SendMessage, SendPhoto, SendRichMessage
from aiogram.types import MessageEntity
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.repeat import RepeatDelivery
from shop_bot.repos.uow import Uow
from shop_bot.services import broadcast as pacing
from shop_bot.services.entities import dump_entities, utf16_len
from shop_bot.services.lifetime import utc_now
from shop_bot.services.repeat import runner
from tests.handlers.harness import TEST_TOKEN, RecordingSession
from tests.unit.repeat_helpers import (
    calls,
    deleted,
    make,
    make_due,
    row,
    sent_ids,
    slots,
    switch_on,
    texts_to,
    tick,
    users,
)
from tests.unit.repeat_helpers import text as repeat_text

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


async def test_switching_on_sends_at_once_and_the_next_one_waits_a_full_interval(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    await users(sessionmaker, {ONE: "ru", TWO: None})
    bid = await make(sessionmaker, "Акция!", interval_minutes=180)
    await switch_on(sessionmaker, bid)
    assert await tick(sessionmaker, bot) == 1
    assert texts_to(bot, ONE) == ["Акция!"] and texts_to(bot, TWO) == ["Акция!"]
    (slot,) = (await slots(sessionmaker, bid)).values()
    assert slot.next_run_at is not None
    assert (
        utc_now() + timedelta(hours=2, minutes=59)
        < slot.next_run_at
        <= utc_now() + timedelta(hours=3)
    )
    assert await tick(sessionmaker, bot) == 0  # nothing is due yet
    assert len(texts_to(bot, ONE)) == 1
    broadcast = await row(sessionmaker, bid)
    assert (broadcast.runs, broadcast.delivered, broadcast.failed) == (1, 2, 0)
    assert broadcast.last_sent_at is not None


async def test_a_paused_broadcast_sends_nothing(sessionmaker, bot) -> None:
    await users(sessionmaker, {ONE: "ru"})
    bid = await make(sessionmaker, "Тихо")
    assert await tick(sessionmaker, bot) == 0
    await switch_on(sessionmaker, bid)
    async with sessionmaker() as session:
        broadcast = await Uow(session).repeat.get(bid)
        assert broadcast is not None
        broadcast.enabled = False
        await session.commit()
    await make_due(sessionmaker, bid, utc_now() - timedelta(hours=1))
    assert await tick(sessionmaker, bot) == 0
    assert texts_to(bot, ONE) == []


async def test_messages_rotate_in_order_and_start_over(sessionmaker, bot) -> None:
    await users(sessionmaker, {ONE: "ru"})
    bid = await make(sessionmaker, "Первое", "Второе", "Третье", delete_previous=False)
    await switch_on(sessionmaker, bid)
    for _ in range(4):
        await tick(sessionmaker, bot)
        await make_due(sessionmaker, bid, utc_now() - timedelta(seconds=1))
    assert texts_to(bot, ONE) == ["Первое", "Второе", "Третье", "Первое"]


async def test_the_new_message_deletes_the_previous_one_for_that_person(
    sessionmaker, bot, monkeypatch
) -> None:
    await users(sessionmaker, {ONE: "ru", TWO: "ru"})
    bid = await make(sessionmaker, "Акция")
    await switch_on(sessionmaker, bid)
    await tick(sessionmaker, bot)
    assert deleted(bot, ONE) == []  # nothing before the first one
    first = sent_ids(bot, ONE)[0]
    await make_due(sessionmaker, bid, utc_now() - timedelta(seconds=1))
    await tick(sessionmaker, bot)
    assert deleted(bot, ONE) == [first] and deleted(bot, TWO) == [sent_ids(bot, TWO)[0]]
    async with sessionmaker() as session:
        saved = {r.user_id: r.message_id for r in await session.scalars(select(RepeatDelivery))}
    assert saved == {ONE: sent_ids(bot, ONE)[1], TWO: sent_ids(bot, TWO)[1]}


async def test_the_old_message_stays_when_deleting_is_off_or_telegram_cannot_delete_it(
    sessionmaker, bot, monkeypatch
) -> None:
    await users(sessionmaker, {ONE: "ru", TWO: "ru"})
    keep = await make(sessionmaker, "Оставить", delete_previous=False)
    await switch_on(sessionmaker, keep)
    for _ in range(2):
        await tick(sessionmaker, bot)
        await make_due(sessionmaker, keep, utc_now() - timedelta(seconds=1))
    assert deleted(bot, ONE) == [] and len(texts_to(bot, ONE)) == 2
    # Older than 48 hours: Telegram refuses to delete it, and nobody minds.
    assert isinstance(bot.session, RecordingSession)
    original = bot.session.make_request

    async def too_old(bot_: Bot, method, timeout=None):
        if type(method).__name__ == "DeleteMessage":
            raise TelegramBadRequest(method=method, message="message can't be deleted")
        return await original(bot_, method, timeout)

    monkeypatch.setattr(bot.session, "make_request", too_old)
    old = await make(sessionmaker, "Старое")
    await switch_on(sessionmaker, old)
    for _ in range(2):
        await tick(sessionmaker, bot)
        await make_due(sessionmaker, old, utc_now() - timedelta(seconds=1))
    assert texts_to(bot, ONE).count("Старое") == 2


async def test_after_downtime_one_send_is_made_not_a_backlog(sessionmaker, bot) -> None:
    await users(sessionmaker, {ONE: "ru"})
    bid = await make(sessionmaker, "Был простой", interval_minutes=60, delete_previous=False)
    await switch_on(sessionmaker, bid)
    await make_due(sessionmaker, bid, utc_now() - timedelta(days=5))
    await tick(sessionmaker, bot)
    await tick(sessionmaker, bot)
    assert texts_to(bot, ONE) == ["Был простой"]
    (slot,) = (await slots(sessionmaker, bid)).values()
    assert slot.next_run_at is not None
    assert utc_now() < slot.next_run_at <= utc_now() + timedelta(hours=1)


async def test_a_restart_neither_repeats_nor_loses_the_planned_send(sessionmaker, bot) -> None:
    await users(sessionmaker, {ONE: "ru"})
    bid = await make(sessionmaker, "Раз", interval_minutes=60)
    await switch_on(sessionmaker, bid)
    await tick(sessionmaker, bot)
    planned = (await slots(sessionmaker, bid))[""].next_run_at
    runner.RUNNING.clear()  # the process restarted: it remembers nothing but the database
    await tick(sessionmaker, bot)
    assert texts_to(bot, ONE) == ["Раз"]
    assert (await slots(sessionmaker, bid))[""].next_run_at == planned


async def test_one_due_send_is_claimed_by_one_caller_only(sessionmaker) -> None:
    bid = await make(sessionmaker, "Раз")
    await switch_on(sessionmaker, bid)
    stale = (await slots(sessionmaker, bid))[""]
    later = utc_now() + timedelta(hours=1)
    async with sessionmaker() as session:
        repo = Uow(session).repeat
        assert await repo.claim(stale, later, advance=True)
        assert not await repo.claim(stale, later + timedelta(hours=1), advance=True)
        await session.commit()
    assert (await slots(sessionmaker, bid))[""].cursor == 1


async def test_a_run_still_going_makes_the_next_one_skip(sessionmaker, bot) -> None:
    await users(sessionmaker, {ONE: "ru"})
    bid = await make(sessionmaker, "Долго", "Ещё", interval_minutes=60)
    await switch_on(sessionmaker, bid)
    slot = (await slots(sessionmaker, bid))[""]
    runner.RUNNING.add((bid, slot.id))  # the previous run has not finished
    assert await tick(sessionmaker, bot) == 0
    assert texts_to(bot, ONE) == []
    after = (await slots(sessionmaker, bid))[""]
    assert after.cursor == 0  # the skipped send did not use up a message
    assert after.next_run_at is not None and after.next_run_at > utc_now()
    runner.RUNNING.clear()
    await make_due(sessionmaker, bid, utc_now() - timedelta(seconds=1))
    await tick(sessionmaker, bot)
    assert texts_to(bot, ONE) == ["Долго"]


async def test_broadcast_send_keeps_plain_paragraphs_and_manual_quotes(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    await users(sessionmaker, {ONE: "ru"})
    body = "🎁 ХАЛЯВА В БОТЕ\n\nОбычный текст под заголовком.\n\nРучная цитата\n\nИ снова обычный."
    entities = dump_entities(
        [
            MessageEntity(
                type="blockquote",
                offset=utf16_len(body[: body.index("Ручная цитата")]),
                length=utf16_len("Ручная цитата"),
            )
        ]
    )
    bid = await make(sessionmaker, repeat_text(body, entities=entities), interval_minutes=60)
    await switch_on(sessionmaker, bid)
    await tick(sessionmaker, bot)
    (sent,) = calls(bot, SendRichMessage)
    assert sent.chat_id == ONE
    assert sent.rich_message.html == (
        "<h3>🎁 ХАЛЯВА В БОТЕ</h3>"
        "<p>Обычный текст под заголовком.</p>"
        "<blockquote>Ручная цитата</blockquote>"
        "<p>И снова обычный.</p>"
    )
