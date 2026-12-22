"""The keys under the chat stay, and come back to a chat that has lost them."""

from collections.abc import Iterator

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramForbiddenError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services import menu_keys
from shop_bot.services.live_screen import SLOTS
from tests.handlers.harness import ADMIN_ID, USER_ID, Chatter

KEYS = ["🎬 Купить видео", "🍀 Зона удачи"]


@pytest.fixture(autouse=True)
def _nobody_checked() -> Iterator[None]:
    menu_keys._checked.clear()
    yield
    menu_keys._checked.clear()


def _menu_messages(client: Chatter) -> list[int]:
    """The ids of the messages that brought the keys under the chat."""
    calls = client.session.calls
    return [
        client.session.sent_ids[id(c)]
        for c in calls
        if id(c) in client.session.sent_ids
        and getattr(c, "reply_markup", None) is not None
        and type(c.reply_markup).__name__ == "ReplyKeyboardMarkup"
    ]


def _deleted(client: Chatter) -> set[int]:
    return {c.message_id for c in client.session.calls if type(c).__name__ == "DeleteMessage"}


async def test_the_keys_stay_while_sections_open_and_the_chat_holds_one_menu(
    client: Chatter,
) -> None:
    """Telegram takes the keys under the chat away with the message that brought them: that
    message stays while sections come and go under it, and a new menu replaces it."""
    await client.say("/start")  # the welcome, with a note that brings the keys
    await client.say("/start")  # the menu
    *older, menu = _menu_messages(client)
    assert set(older) <= _deleted(client)
    await client.tap("💎 Полный доступ")
    await client.tap("📂 Мой архив")
    assert menu not in _deleted(client)
    await client.press("Назад")
    *_, again = _menu_messages(client)
    assert again != menu and menu in _deleted(client) and again not in _deleted(client)


async def _lose_menu(chat_id: int) -> None:
    """A chat from before the menu's message was remembered: the bot knows of no keys there."""
    await SLOTS.storage.set_data(SLOTS._menu(chat_id), {})


async def test_a_lost_menu_comes_back_once_with_the_next_press(client: Chatter) -> None:
    await client.say("/start")
    await _lose_menu(USER_ID)
    before = len(_menu_messages(client))
    await client.press_data(SysCb(name="games").pack())  # «🍀 Зона удачи» under a broadcast
    *_, note = _menu_messages(client)
    assert client.text().startswith("🎡 Колесо удачи")  # the section itself is shown as before
    assert client.menu()[0] == KEYS
    await client.press_data(SysCb(name="full_access").pack())
    assert len(_menu_messages(client)) == before + 1 and note not in _deleted(client)


async def test_the_language_picker_and_an_admin_get_no_extra_menu(
    client: Chatter, admin: Chatter
) -> None:
    client.auto_lang = None
    await client.say("/start")  # a new person picks the language first
    assert _menu_messages(client) == []
    await admin.say("/start")
    await _lose_menu(ADMIN_ID)
    before = len(_menu_messages(admin))
    await admin.press_data(SysCb(name="full_access").pack())
    assert len(_menu_messages(admin)) == before


async def _age_menu(chat_id: int) -> None:
    """The keys were brought long ago and not used since: the chat may have been cleared."""
    await SLOTS.storage.set_data(SLOTS._menu(chat_id), {"id": await SLOTS.menu(chat_id), "at": 0})


async def test_after_a_long_silence_a_press_under_a_message_renews_the_menu(
    client: Chatter,
) -> None:
    await client.say("/start")
    *_, old = _menu_messages(client)
    await _age_menu(USER_ID)
    await client.press_data(SysCb(name="full_access").pack())
    *_, new = _menu_messages(client)
    assert new != old and old in _deleted(client)


async def test_a_pressed_key_proves_the_menu_is_there(client: Chatter) -> None:
    await client.say("/start")
    before = _menu_messages(client)
    await _age_menu(USER_ID)
    await client.tap("💎 Полный доступ")
    await client.press_data(SysCb(name="games").pack())
    assert _menu_messages(client) == before


async def test_a_typed_text_is_answered_with_the_menu(client: Chatter) -> None:
    await client.say("/start")
    before = len(_menu_messages(client))
    await client.say("где меню?")
    assert client.text().startswith("Пользуйся кнопками")
    assert len(_menu_messages(client)) == before + 1 and client.menu()[0] == KEYS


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
    await _lose_menu(USER_ID)
    await _lose_menu(ADMIN_ID)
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


async def test_an_unreachable_chat_is_tried_once(
    client: Chatter,
    sessionmaker: async_sessionmaker,
    bot: Bot,
    config: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await client.say("/start")
    await _lose_menu(USER_ID)
    tried: list[int] = []

    async def refuse(_bot: Bot, chat_id: int, *_: object, **__: object) -> None:
        tried.append(chat_id)
        raise TelegramForbiddenError(method=None, message="blocked")  # type: ignore[arg-type]

    monkeypatch.setattr(Bot, "send_message", refuse)
    await _restore(sessionmaker, bot, config)
    await _restore(sessionmaker, bot, config)
    assert tried == [USER_ID]
