"""The newbie's timed messages sent before their ids were kept (services/ping_legacy.py), outside
the site: one in Telegram cannot be found, its row is settled all the same; once settled, or
with nothing to settle, a person's update costs one look at the base."""

from collections.abc import AsyncIterator
from datetime import datetime
from typing import Any

import pytest
from aiogram import Bot, Dispatcher
from aiogram.methods import DeleteMessage
from aiogram.types import Chat, Message, Update, User
from sqlalchemy import event, select
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.newbie_pings import GONE, NewbiePing
from shop_bot.main import build_dispatcher
from shop_bot.repos.uow import Uow
from shop_bot.services import ping_legacy
from shop_bot.services.ping_cleanup import clear
from tests.handlers.harness import RecordingSession
from tests.unit.pings_fakes import NEWBIE, T0, newbie, shown
from tests.unit.pings_fakes import bot as bot
from tests.unit.pings_fakes import config as config


class Site:
    """A web chat where the person has nothing."""

    def __init__(self) -> None:
        self.reads = 0

    async def history(self, user_id: int) -> list[dict[str, Any]]:
        self.reads += 1
        return []

    async def delete(self, user_id: int, message_id: int) -> bool:
        raise AssertionError("nothing to delete")


@pytest.fixture
async def site() -> AsyncIterator[Site]:
    found = Site()
    ping_legacy.set_site(found)
    yield found
    ping_legacy.set_site(None)


@pytest.fixture
def dp(config: Settings, sessionmaker: async_sessionmaker) -> Dispatcher:
    return build_dispatcher(config, sessionmaker)


async def _old(uow: Uow, kind: str = "no_luck", status: str = "done") -> None:
    uow.add(NewbiePing(user_id=NEWBIE, kind=kind, status=status, sent_at=T0))
    await uow.commit()


async def _write(dp: Dispatcher, bot: Bot) -> None:
    person = User(id=NEWBIE, is_bot=False, first_name="Аня", language_code="ru")
    chat = Chat(id=NEWBIE, type="private")
    message = Message(message_id=7, date=datetime.now(), chat=chat, from_user=person, text="/start")
    await dp.feed_update(bot, Update(update_id=1, message=message))


async def _rows(uow: Uow) -> list[tuple[str, int | None]]:
    uow.session.expire_all()
    found = await uow.session.execute(select(NewbiePing.kind, NewbiePing.message_id))
    return sorted((kind, message_id) for kind, message_id in found.all())


def _deleted(bot: Bot) -> list[DeleteMessage]:
    assert isinstance(bot.session, RecordingSession)
    return [c for c in bot.session.calls if isinstance(c, DeleteMessage) and c.message_id != 7]


async def test_an_old_telegram_message_is_settled_on_the_next_message(
    uow: Uow, bot: Bot, dp: Dispatcher, site: Site
) -> None:
    await newbie(uow)
    await _old(uow)
    await _old(uow, "free_try", status="failed")  # never sent: nothing to look for
    await _write(dp, bot)
    assert shown(bot) and _deleted(bot) == []  # the menu came; nothing to delete in Telegram
    assert await _rows(uow) == [("free_try", None), ("no_luck", GONE)]
    assert site.reads == 1
    await _write(dp, bot)
    assert site.reads == 1


async def test_without_the_web_chat_the_row_is_settled_all_the_same(
    uow: Uow, bot: Bot, dp: Dispatcher
) -> None:
    await newbie(uow)
    await _old(uow)
    await _write(dp, bot)
    assert shown(bot) and await _rows(uow) == [("no_luck", GONE)]


async def test_once_settled_an_update_costs_one_look(
    uow: Uow, bot: Bot, config: Settings, engine: AsyncEngine, site: Site
) -> None:
    await newbie(uow)
    await _old(uow)
    await ping_legacy.settle(uow, config, NEWBIE, await clear(uow, bot, NEWBIE))
    await uow.commit()
    statements: list[str] = []

    def seen(*args: Any) -> None:
        statements.append(args[2])

    event.listen(engine.sync_engine, "before_cursor_execute", seen)
    try:
        assert await clear(uow, bot, NEWBIE) == []
    finally:
        event.remove(engine.sync_engine, "before_cursor_execute", seen)
    assert len(statements) == 1 and not uow.session.dirty
