"""The keys under the chat come back in the background (services/menu_keys.restore)."""

from collections.abc import Iterator

import pytest
from aiogram import Bot
from aiogram.exceptions import (
    TelegramAPIError,
    TelegramForbiddenError,
    TelegramNetworkError,
    TelegramRetryAfter,
)
from aiogram.methods import SendMessage
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services import admins, jobs, menu_keys
from shop_bot.services.identity import GUEST_MIN
from tests.handlers.harness import ADMIN_ID, USER_ID, Chatter
from tests.handlers.menu_helpers import KEYS, lose_menu, menu_messages


@pytest.fixture(autouse=True)
def _nobody_checked() -> Iterator[None]:
    menu_keys._checked.clear()
    menu_keys._failed.clear()
    yield
    menu_keys._checked.clear()
    menu_keys._failed.clear()


async def _restore(maker: async_sessionmaker, bot: Bot, config: Settings) -> None:
    async with maker() as session:
        await menu_keys.restore(Uow(session), bot, config)


async def test_the_background_gives_a_lost_menu_back_once_and_silently(
    client: Chatter, admin: Chatter, sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    await client.say("/start")
    await admin.say("/start")
    before = len(client.session.calls)
    await _restore(sessionmaker, bot, config)
    assert len(client.session.calls) == before  # everyone has the menu
    menu_keys._checked.clear()
    await lose_menu(USER_ID)
    await lose_menu(ADMIN_ID)
    await _restore(sessionmaker, bot, config)
    menu_keys._checked.clear()  # as after a restart: the chat is remembered to have it
    await _restore(sessionmaker, bot, config)
    (note,) = client.session.calls[before:]
    assert note.chat_id == USER_ID and note.disable_notification
    assert note.text == menu_keys.MENU_NOTE and client.menu()[0] == KEYS


async def test_a_person_who_has_not_picked_a_language_is_not_written_to(
    client: Chatter, sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    client.auto_lang = None
    await client.say("/start")
    before = len(client.session.calls)
    await _restore(sessionmaker, bot, config)
    assert len(client.session.calls) == before


def _failing(monkeypatch: pytest.MonkeyPatch, error: TelegramAPIError) -> list[int]:
    """Telegram refuses every message with `error`; returns the chats that were tried."""
    tried: list[int] = []

    async def refuse(_bot: Bot, chat_id: int, *_: object, **__: object) -> None:
        tried.append(chat_id)
        raise error

    monkeypatch.setattr(Bot, "send_message", refuse)
    return tried


METHOD = SendMessage(chat_id=USER_ID, text="-")


async def test_a_client_who_blocked_the_bot_is_marked_and_left_alone(
    client: Chatter,
    sessionmaker: async_sessionmaker,
    bot: Bot,
    config: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await client.say("/start")
    await lose_menu(USER_ID)
    tried = _failing(monkeypatch, TelegramForbiddenError(METHOD, "blocked"))
    await _restore(sessionmaker, bot, config)
    menu_keys._checked.clear()
    await _restore(sessionmaker, bot, config)
    assert tried == [USER_ID]


@pytest.mark.parametrize(
    "error", [TelegramRetryAfter(METHOD, "slow", 5), TelegramNetworkError(METHOD, "timeout")]
)
async def test_a_passing_failure_stops_the_tick_and_is_tried_again(
    client: Chatter,
    sessionmaker: async_sessionmaker,
    bot: Bot,
    config: Settings,
    monkeypatch: pytest.MonkeyPatch,
    error: TelegramAPIError,
) -> None:
    await client.say("/start")
    await lose_menu(USER_ID)
    async with sessionmaker() as session:
        session.add(User(id=USER_ID + 1, lang="ru"))
        await session.commit()
    tried = _failing(monkeypatch, error)
    await _restore(sessionmaker, bot, config)
    assert tried == [USER_ID]
    await _restore(sessionmaker, bot, config)
    assert tried == [USER_ID, USER_ID]
    await _restore(sessionmaker, bot, config)
    slowed = isinstance(error, TelegramRetryAfter)  # says nothing about the chat itself
    assert tried[-1] == (USER_ID if slowed else USER_ID + 1)  # the next one gets its turn


async def test_the_tick_writes_only_to_clients_in_their_language(
    client: Chatter, sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    async with sessionmaker() as session:
        session.add_all(
            [
                User(id=1, lang="ru", banned=True),
                User(id=2, lang="ru", blocked=True),
                User(id=3, lang="ru"),
                User(id=4, lang="en"),
                User(id=GUEST_MIN + 1, lang="ru"),
            ]
        )
        await admins.add(Uow(session), config, ADMIN_ID, 3)
        await session.commit()
    await jobs.tick(bot, sessionmaker, config)
    (note,) = [c for c in client.session.calls if type(c).__name__ == "SendMessage"]
    assert note.chat_id == 4 and note.text == "⌨️ Menu — use the buttons below."


async def test_a_tick_writes_to_a_few_chats(
    client: Chatter,
    sessionmaker: async_sessionmaker,
    bot: Bot,
    config: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(menu_keys, "PER_TICK", 2)
    async with sessionmaker() as session:
        session.add_all([User(id=i, lang="ru") for i in range(1, 6)])
        await session.commit()
    for done in (2, 4, 5):
        await _restore(sessionmaker, bot, config)
        assert len(menu_messages(client)) == done
