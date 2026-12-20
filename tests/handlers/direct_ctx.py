"""Admin handlers called directly, with a real unit of work and a recording bot: the way to
reach the lines of a screen without pressing through the dispatcher."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Any

from aiogram import Bot
from aiogram.fsm.context import FSMContext
from aiogram.fsm.storage.base import StorageKey
from aiogram.fsm.storage.memory import MemoryStorage
from aiogram.types import CallbackQuery, Chat, Message, MessageEntity, User
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.handlers.context import Ctx
from shop_bot.repos.uow import Uow
from shop_bot.services.stars_bot import StarsBot
from tests.handlers.harness import ADMIN_ID, RecordingSession


def person(user_id: int) -> User:
    return User(id=user_id, is_bot=False, first_name="Админ", username="tester")


def typed(
    bot: Bot,
    text: str,
    user_id: int = ADMIN_ID,
    message_id: int = 5,
    entities: list[MessageEntity] | None = None,
) -> Message:
    return Message(
        message_id=message_id,
        date=datetime.now(),
        chat=Chat(id=user_id, type="private"),
        from_user=person(user_id),
        text=text,
        entities=entities,
    ).as_(bot)


def pressed(bot: Bot, user_id: int = ADMIN_ID) -> CallbackQuery:
    return CallbackQuery(
        id="q", from_user=person(user_id), chat_instance="ci", data="x", message=None
    ).as_(bot)


def calls(bot: Bot, name: str) -> list[Any]:
    assert isinstance(bot.session, RecordingSession)
    return [c for c in bot.session.calls if type(c).__name__ == name]


@asynccontextmanager
async def direct(
    maker: async_sessionmaker,
    config: Settings,
    bot: Bot,
    user_id: int = ADMIN_ID,
    stars: StarsBot | None = None,
) -> AsyncIterator[Ctx]:
    state = FSMContext(MemoryStorage(), StorageKey(bot.id, user_id, user_id))
    async with maker() as session:
        yield Ctx(
            bot=bot,
            uow=Uow(session),
            state=state,
            config=config,
            user_id=user_id,
            edit_mode=False,
            maker=maker,
            stars=stars or StarsBot(),
        )
