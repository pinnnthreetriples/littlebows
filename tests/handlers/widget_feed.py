"""Helpers for tests that feed a `widget_query` update to the dispatcher."""

from typing import Any

from aiogram import Bot, Dispatcher
from aiogram.methods import AnswerWidgetQuery
from aiogram.types import Update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from tests.handlers.harness import USER_ID, RecordingSession


def raw_query(user_id: int = USER_ID, data: str = "hi:1", **extra: Any) -> dict[str, Any]:
    return {
        "update_id": 1,
        "widget_query": {
            "id": "wq1",
            "from": {"id": user_id, "is_bot": False, "first_name": "Тест", "language_code": "ru"},
            "chat": {"id": user_id, "type": "private"},
            "message_id": 77,
            "chat_instance": "ci",
            "type": {"type": "data"},
            "data": data,
            **extra,
        },
    }


async def feed(dp: Dispatcher, bot: Bot, raw: dict[str, Any]) -> Any:
    return await dp.feed_update(bot, Update.model_validate(raw, context={"bot": bot}))


def calls(bot: Bot, kind: type) -> list[Any]:
    assert isinstance(bot.session, RecordingSession)
    return [c for c in bot.session.calls if isinstance(c, kind)]


def answers(bot: Bot) -> list[str | None]:
    return [a.data for a in calls(bot, AnswerWidgetQuery)]


async def ban_user(sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        user, _ = await uow.users.touch(USER_ID, "tester", "Тест", None)
        user.banned = True
        await uow.commit()
