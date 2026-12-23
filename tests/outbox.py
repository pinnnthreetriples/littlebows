"""The saved messages to the admins (services/admin_alerts.py) as the tests look at them."""

from datetime import timedelta

import pytest
from aiogram.methods import SendMessage
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.admin_alerts import AdminAlert
from shop_bot.services import admin_alerts
from shop_bot.services.lifetime import utc_now
from tests.handlers.harness import ADMIN_ID, RecordingSession

MINUTE = timedelta(minutes=1)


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
