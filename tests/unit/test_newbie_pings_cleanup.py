"""The newbie's timed messages go once they have done their job (services/ping_cleanup.py): on the
person's next message or press, and before the next one is sent."""

import logging
from datetime import datetime, timedelta
from typing import Any

import pytest
from aiogram import Bot, Dispatcher
from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import DeleteMessage, TelegramMethod
from aiogram.types import CallbackQuery, Chat, Message, Update, User
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.newbie_pings import GONE, NewbiePing
from shop_bot.db.models.visits import SectionVisit
from shop_bot.main import build_dispatcher
from shop_bot.repos.newbie_pings import NewbiePingRepo
from shop_bot.repos.uow import Uow
from shop_bot.services.ping_cleanup import clear
from tests.handlers.harness import TEST_TOKEN, RecordingSession
from tests.unit.pings_fakes import NEWBIE, T0, Clock, first_button, newbie, sent, shown, tick
from tests.unit.pings_fakes import bot as bot
from tests.unit.pings_fakes import clock as clock
from tests.unit.pings_fakes import config as config

WRITTEN = 7  # the id of what the person writes


class Refusing(RecordingSession):
    """Telegram that deletes nothing: the message is too old."""

    async def make_request(self, bot: Bot, method: TelegramMethod[Any], timeout: int | None = None):
        if isinstance(method, DeleteMessage):
            self.calls.append(method)
            raise TelegramBadRequest(method, "Bad Request: message can't be deleted")
        return await super().make_request(bot, method, timeout)


@pytest.fixture
def dp(config: Settings, sessionmaker: async_sessionmaker) -> Dispatcher:
    return build_dispatcher(config, sessionmaker)


def _deleted(bot: Bot) -> list[tuple[int | str, int]]:
    """Deleted messages of the bot's (a screen may also delete the person's own message)."""
    assert isinstance(bot.session, RecordingSession)
    calls = bot.session.calls
    return [
        (c.chat_id, c.message_id)
        for c in calls
        if isinstance(c, DeleteMessage) and c.message_id != WRITTEN
    ]


def _ids(bot: Bot) -> list[int]:
    assert isinstance(bot.session, RecordingSession)
    return [bot.session.sent_ids[id(call)] for call in sent(bot)]


async def _kept(uow: Uow) -> list[tuple[str, int | None]]:
    uow.session.expire_all()
    found = await uow.session.execute(select(NewbiePing.kind, NewbiePing.message_id))
    return sorted((kind, message_id) for kind, message_id in found.all())


def _person() -> User:
    return User(id=NEWBIE, is_bot=False, first_name="Аня", language_code="ru")


def _message(text: str = "привет") -> Message:
    chat = Chat(id=NEWBIE, type="private")
    return Message(
        message_id=WRITTEN, date=datetime.now(), chat=chat, from_user=_person(), text=text
    )


async def _write(dp: Dispatcher, bot: Bot, text: str = "привет") -> None:
    await dp.feed_update(bot, Update(update_id=1, message=_message(text)))


async def _press(dp: Dispatcher, bot: Bot, message_id: int, data: str) -> None:
    chat = Chat(id=NEWBIE, type="private")
    message = Message(message_id=message_id, date=datetime.now(), chat=chat, text="x")
    query = CallbackQuery(
        id="q", from_user=_person(), chat_instance="c", message=message, data=data
    )
    await dp.feed_update(bot, Update(update_id=2, callback_query=query))


async def test_the_message_goes_on_the_next_message_of_the_person(
    uow: Uow, bot: Bot, config: Settings, clock: Clock, dp: Dispatcher
) -> None:
    await newbie(uow)
    clock.at(5)
    await tick(uow, bot, config)
    [ping] = _ids(bot)
    assert await _kept(uow) == [("no_luck", ping)]
    await _write(dp, bot)
    assert _deleted(bot) == [(NEWBIE, ping)]
    assert await _kept(uow) == [("no_luck", GONE)]  # the row stays: they had it
    await _write(dp, bot)
    # Once; the answer's menu (services/menu_keys.py) also replaces the one before it.
    assert _deleted(bot).count((NEWBIE, ping)) == 1


async def test_the_next_message_deletes_the_one_before(
    uow: Uow, bot: Bot, config: Settings, clock: Clock
) -> None:
    await newbie(uow)
    uow.add(SectionVisit(user_id=NEWBIE, section="games", first_at=T0 + timedelta(minutes=3)))
    await uow.commit()
    clock.at(8)
    await tick(uow, bot, config)
    clock.at(13)
    await tick(uow, bot, config)
    first, second = _ids(bot)
    assert _deleted(bot) == [(NEWBIE, first)]
    assert await _kept(uow) == [("free_try", GONE), ("luck_discount", second)]


async def test_a_message_that_cannot_be_deleted_is_forgotten_and_the_update_handled(
    uow: Uow, config: Settings, clock: Clock, dp: Dispatcher, caplog: pytest.LogCaptureFixture
) -> None:
    bot = Bot(TEST_TOKEN, session=Refusing())
    await newbie(uow)
    clock.at(5)
    await tick(uow, bot, config)
    [ping] = _ids(bot)
    with caplog.at_level(logging.INFO, logger="shop_bot.services.ping_cleanup"):
        await _write(dp, bot, "/start")
    assert _deleted(bot) == [(NEWBIE, ping)]
    assert "not deleted" in caplog.text
    assert len(shown(bot)) > 1  # the menu came all the same
    assert await _kept(uow) == [("no_luck", GONE)]


async def test_the_pressed_message_is_only_forgotten(
    uow: Uow, bot: Bot, config: Settings, clock: Clock, dp: Dispatcher
) -> None:
    """Its button opens the next screen in it: deleting it would take that screen away."""
    await newbie(uow)
    clock.at(5)
    await tick(uow, bot, config)
    [ping] = _ids(bot)
    data = first_button(bot, 0).callback_data
    assert data is not None
    await _press(dp, bot, ping, data)
    assert _deleted(bot) == []
    assert await _kept(uow) == [("no_luck", GONE)]


async def test_a_person_without_messages_costs_one_look(uow: Uow, bot: Bot) -> None:
    await newbie(uow)
    assert not await clear(uow, bot, NEWBIE)
    assert _deleted(bot) == [] and not uow.session.dirty


async def test_a_message_on_the_site_is_not_looked_for_in_telegram(
    uow: Uow, bot: Bot, dp: Dispatcher
) -> None:
    """A guest's message moved with the guest to the Telegram account: its id is the page's."""
    await newbie(uow)
    uow.add(NewbiePing(user_id=NEWBIE, kind="no_luck", status="done", sent_at=T0, message_id=3,
                       on_site=True))  # fmt: skip
    await uow.commit()
    await _write(dp, bot)
    assert _deleted(bot) == [] and await _kept(uow) == [("no_luck", 3)]


async def test_a_broken_cleanup_never_stops_the_update(
    uow: Uow, bot: Bot, dp: Dispatcher, monkeypatch: pytest.MonkeyPatch
) -> None:
    await newbie(uow)

    async def broken(*_args: object) -> None:
        raise RuntimeError("database is locked")

    monkeypatch.setattr(NewbiePingRepo, "shown", broken)
    await _write(dp, bot, "/start")
    assert shown(bot)  # the menu came all the same
