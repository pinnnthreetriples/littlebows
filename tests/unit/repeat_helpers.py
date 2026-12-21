"""Building blocks for the repeating-broadcast tests: users, broadcasts, ticks, what was sent."""

from datetime import datetime
from typing import Any

from aiogram import Bot
from aiogram.methods import DeleteMessage, SendMessage, SendPhoto, SendRichMessage, SendVideo
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.repeat import RepeatBroadcast, RepeatSlot
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from shop_bot.services.repeat import manage, runner
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, RecordingSession
from tests.handlers.harness_calls import as_plain

CONFIG = Settings(bot_token=TEST_TOKEN, admin_ids=frozenset({ADMIN_ID}))


def text(body: str, **extra: Any) -> dict[str, Any]:
    return {"kind": "text", "file_id": None, "text": body, "entities": []} | extra


async def users(maker: async_sessionmaker, langs: dict[int, str | None]) -> None:
    async with maker() as session:
        for user_id, lang in langs.items():
            session.add(User(id=user_id, first_name=f"u{user_id}", lang=lang))
        await session.commit()


async def make(maker: async_sessionmaker, *messages: str | dict[str, Any], **fields: Any) -> int:
    """A finished (wizard-less), switched-off broadcast with these messages."""
    contents = [text(m) if isinstance(m, str) else m for m in messages]
    async with maker() as session:
        uow = Uow(session)
        broadcast = await manage.create(uow, contents[0])
        for content in contents[1:]:
            await manage.add_message(uow, broadcast, content)
        broadcast.step = 0
        for name, value in fields.items():
            setattr(broadcast, name, value)
        await uow.commit()
        return broadcast.id


async def switch_on(maker: async_sessionmaker, broadcast_id: int, now: datetime | None = None):
    async with maker() as session:
        uow = Uow(session)
        broadcast = await uow.repeat.get(broadcast_id)
        assert broadcast is not None
        await manage.switch_on(uow, broadcast, now or utc_now(), CONFIG.tz)
        await uow.commit()


async def tick(maker: async_sessionmaker, bot: Bot) -> int:
    """One pass of the background job, then waits for the sends it started."""
    async with maker() as session:
        started = await runner.start_due(Uow(session), bot, maker, CONFIG)
    await runner.drain()
    return started


async def slots(maker: async_sessionmaker, broadcast_id: int) -> dict[str, RepeatSlot]:
    async with maker() as session:
        found = await Uow(session).repeat.slots(broadcast_id)
        return {slot.lang: slot for slot in found}


async def make_due(maker: async_sessionmaker, broadcast_id: int, when: datetime) -> None:
    """Pretends the planned send of every slot of the broadcast is due at `when`."""
    async with maker() as session:
        for slot in await Uow(session).repeat.slots(broadcast_id):
            slot.next_run_at = when
        await session.commit()


async def row(maker: async_sessionmaker, broadcast_id: int) -> RepeatBroadcast:
    async with maker() as session:
        broadcast = await session.scalar(
            select(RepeatBroadcast).where(RepeatBroadcast.id == broadcast_id)
        )
        assert broadcast is not None
        return broadcast


def calls(bot: Bot, kind: type) -> list[Any]:
    assert isinstance(bot.session, RecordingSession)
    return [c for c in bot.session.calls if isinstance(c, kind)]


def texts_to(bot: Bot, chat_id: int) -> list[str]:
    """What a person was sent, in order (the text, or the caption of a photo or a video)."""
    sent = [
        c
        for c in calls(bot, SendMessage | SendRichMessage | SendPhoto | SendVideo)
        if c.chat_id == chat_id
    ]
    return [
        as_plain(c).text
        if isinstance(c, SendMessage | SendRichMessage)
        else (getattr(c, "caption", None) or "")
        for c in sent
    ]


def deleted(bot: Bot, chat_id: int) -> list[int]:
    return [c.message_id for c in calls(bot, DeleteMessage) if c.chat_id == chat_id]


def sent_ids(bot: Bot, chat_id: int) -> list[int]:
    """The ids Telegram gave the messages sent to a person, in order."""
    assert isinstance(bot.session, RecordingSession)
    sent = [
        c
        for c in calls(bot, SendMessage | SendRichMessage | SendPhoto | SendVideo)
        if c.chat_id == chat_id
    ]
    return [bot.session.sent_ids[id(c)] for c in sent]
