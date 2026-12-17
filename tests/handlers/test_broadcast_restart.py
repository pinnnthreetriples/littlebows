"""A one-off broadcast cut by a restart goes on after the start: nobody gets it twice, at most the
one person being written to at that moment misses it."""

import asyncio
from collections.abc import AsyncIterator
from datetime import timedelta
from typing import Any

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramForbiddenError
from aiogram.methods import CopyMessage, TelegramMethod
from sqlalchemy import update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.one_off import OneOffBroadcast
from shop_bot.db.models.shop import User
from shop_bot.handlers.admin import broadcast_send
from shop_bot.repos.uow import Uow
from shop_bot.services import broadcast as pacing
from shop_bot.services.lifetime import utc_now
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, Chatter, RecordingSession

PEOPLE = [101, 102, 103, 104, 105]
DRAFT = {"chat_id": ADMIN_ID, "message_id": 9, "variants": {"en": 10}, "variant_content": {}}


class Telegram(RecordingSession):
    """`got`: who was asked to be sent the message, in order. The send to `stuck` waits for an
    answer that never comes; `blocked` has blocked the bot."""

    def __init__(self) -> None:
        super().__init__()
        self.got: list[int] = []
        self.stuck = self.blocked = 0
        self.reached = asyncio.Event()
        self.before: Any = None

    async def make_request(self, bot: Bot, method: TelegramMethod[Any], timeout: int | None = None):
        if isinstance(method, CopyMessage):
            self.got.append(int(method.chat_id))
            if self.before is not None:
                await self.before(method)
            if method.chat_id == self.stuck:
                self.reached.set()
                await asyncio.Event().wait()
            if method.chat_id == self.blocked:
                raise TelegramForbiddenError(method=method, message="blocked")
        return await super().make_request(bot, method, timeout)

    def told(self, part: str) -> list[str]:
        """What the admin was told, the messages with `part` in them."""
        texts = [getattr(call, "text", None) or "" for call in self.calls]
        return [text for text in texts if part in text]


@pytest.fixture
def telegram() -> Telegram:
    return Telegram()


@pytest.fixture
async def bot(telegram: Telegram) -> AsyncIterator[Bot]:
    bot = Bot(TEST_TOKEN, session=telegram)
    yield bot
    await bot.session.close()


@pytest.fixture(autouse=True)
async def people(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> AsyncIterator[None]:
    monkeypatch.setattr(pacing, "SEND_DELAY", 0.0)
    async with sessionmaker() as session:
        for user_id in PEOPLE:
            lang = "en" if user_id == 104 else "ru"
            session.add(User(id=user_id, first_name="a", lang=lang))
        await session.commit()
    yield
    await broadcast_send.stop()


async def _done() -> None:
    await asyncio.gather(*broadcast_send._tasks)


async def _start_again(bot: Bot, maker: async_sessionmaker, config: Settings) -> None:
    """What main.py does at the start, and then everything it has started ends."""
    await broadcast_send.resume(bot, maker, config)
    await _done()


async def _saved(maker: async_sessionmaker, **fields: Any) -> int:
    """A broadcast the process before this one had started."""
    async with maker() as session:
        uow = Uow(session)
        broadcast_id = await uow.one_off.start(DRAFT, utc_now())
        assert broadcast_id is not None
        if fields:
            await session.execute(update(OneOffBroadcast).values(**fields))
        await uow.commit()
        return broadcast_id


async def test_a_restart_in_the_middle_loses_nobody_else_and_repeats_nobody(
    admin: Chatter,
    bot: Bot,
    telegram: Telegram,
    sessionmaker: async_sessionmaker,
    config: Settings,
) -> None:
    telegram.stuck = 102
    await admin.say("/admin")
    await admin.press("📣 Рассылка")
    await admin.press("📨 Разовая рассылка")
    await admin.say("Скидка 20%", message_id=501)
    await admin.press("🚀 Отправить всем")
    await admin.press("Да, отправить")
    await telegram.reached.wait()
    await broadcast_send.stop()  # the process ends while 102 is being written to
    telegram.stuck = 0
    await _start_again(bot, sessionmaker, config)
    assert [user_id for user_id in telegram.got if user_id in PEOPLE] == PEOPLE  # each one once
    assert telegram.told("рассылка продолжается. Осталось написать: 3")
    assert len(telegram.told("Рассылка завершена")) == 1
    await _start_again(bot, sessionmaker, config)  # finished: the next start has nothing to do
    assert len(telegram.told("Рассылка завершена")) == 1


async def test_each_turn_is_saved_before_the_send(
    bot: Bot, telegram: Telegram, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    """So even a killed process cannot write to the same person again."""
    broadcast_id = await _saved(sessionmaker)

    async def look(method: CopyMessage) -> None:
        async with sessionmaker() as session:
            row = await Uow(session).one_off.get(broadcast_id)
            assert row is not None and row.cursor == method.chat_id

    telegram.before = look
    await _start_again(bot, sessionmaker, config)
    assert telegram.got == PEOPLE and telegram.told("Доставлено: 5")


async def test_the_rest_get_their_language_and_the_report_counts_everybody(
    bot: Bot, telegram: Telegram, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await _saved(sessionmaker, cursor=102, delivered=1, blocked=1)
    async with sessionmaker() as session:  # came after the broadcast was started
        later = utc_now() + timedelta(minutes=1)
        session.add(User(id=106, first_name="new", lang="ru", created_at=later))
        await session.commit()
    telegram.blocked = 105
    await _start_again(bot, sessionmaker, config)
    copies = [c for c in telegram.calls if isinstance(c, CopyMessage)]
    assert [(c.chat_id, c.message_id) for c in copies] == [(103, 9), (104, 10)]
    assert telegram.got == [103, 104, 105]
    assert telegram.told("Доставлено: 3, заблокировали бота: 2, ошибок: 0")
    async with sessionmaker() as session:
        blocked = await session.get(User, 105)
        assert blocked is not None and blocked.blocked


async def test_a_broadcast_over_a_day_old_is_not_continued(
    bot: Bot, telegram: Telegram, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await _saved(sessionmaker, created_at=utc_now() - timedelta(hours=24, minutes=1))
    await _start_again(bot, sessionmaker, config)
    assert telegram.calls == []
    async with sessionmaker() as session:
        assert await Uow(session).one_off.unfinished() == []


async def test_the_same_draft_starts_once(sessionmaker: async_sessionmaker) -> None:
    """Two quick taps on «Да, отправить» are one broadcast."""
    await _saved(sessionmaker)
    async with sessionmaker() as session:
        assert await Uow(session).one_off.start(DRAFT, utc_now()) is None
