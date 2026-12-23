"""The saved messages to the admins (services/admin_alerts.py) as the tests look at them."""

from datetime import timedelta

import pytest
from aiogram import Bot
from aiogram.methods import SendMessage
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.admin_alerts import AdminAlert
from shop_bot.repos.uow import Uow
from shop_bot.services import admin_alerts
from shop_bot.services.lifetime import utc_now
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, RecordingSession

MINUTE = timedelta(minutes=1)
HELPER = 43  # the second admin
CONFIG = Settings(bot_token=TEST_TOKEN, admin_ids=(ADMIN_ID, HELPER))


def pass_time(monkeypatch: pytest.MonkeyPatch, by: timedelta) -> None:
    """For the saved messages it is `by` later than now."""
    then = utc_now() + by
    monkeypatch.setattr(admin_alerts, "utc_now", lambda: then)


async def left(maker: async_sessionmaker) -> list[str]:
    """The messages nobody has yet."""
    async with maker() as session:
        return list(await session.scalars(select(AdminAlert.text).order_by(AdminAlert.id)))


def told(telegram: RecordingSession, chat_id: int = ADMIN_ID) -> list[SendMessage]:
    """What the chat got."""
    return [c for c in telegram.calls if isinstance(c, SendMessage) and c.chat_id == chat_id]


def texts(telegram: RecordingSession, chat_id: int = ADMIN_ID) -> list[str]:
    return [message.text for message in told(telegram, chat_id)]


async def say(maker: async_sessionmaker, bot: Bot, text: str, **kw) -> None:
    async with maker() as session:
        await admin_alerts.tell(Uow(session), bot, CONFIG, text, **kw)


async def job(maker: async_sessionmaker, bot: Bot) -> None:
    async with maker() as session:
        await admin_alerts.send_left(Uow(session), bot, CONFIG)
