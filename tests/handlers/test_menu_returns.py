"""The keys under the chat stay, and come back with what the client does next."""

from datetime import datetime

from aiogram import Bot
from aiogram.types import Chat, Message

from shop_bot.keyboards.callbacks import SysCb
from shop_bot.services.live_screen import PINNED_MAX, SLOTS, carry_menu
from shop_bot.services.web_scope import WEB_USER
from tests.handlers.harness import ADMIN_ID, USER_ID, Chatter
from tests.handlers.menu_helpers import KEYS, age_menu, deleted, lose_menu, menu_messages


async def test_the_keys_stay_while_sections_open_and_the_chat_holds_one_menu(
    client: Chatter,
) -> None:
    """Telegram takes the keys under the chat away with the message that brought them: that
    message stays while sections come and go under it, and a new menu replaces it."""
    await client.say("/start")  # the welcome, with a note that brings the keys
    await client.say("/start")  # the menu
    *older, menu = menu_messages(client)
    assert set(older) <= deleted(client)
    await client.tap("💎 Полный доступ")
    await client.tap("📂 Мой архив")
    assert menu not in deleted(client)
    await client.press("Назад")
    *_, again = menu_messages(client)
    assert again != menu and menu in deleted(client) and again not in deleted(client)


async def test_a_lost_menu_comes_back_once_with_the_next_press(client: Chatter) -> None:
    await client.say("/start")
    await lose_menu(USER_ID)
    before = len(menu_messages(client))
    await client.press_data(SysCb(name="games").pack())  # «🍀 Зона удачи» under a broadcast
    *_, note = menu_messages(client)
    assert client.text().startswith("🎡 Колесо удачи")  # the section itself is shown as before
    assert client.menu()[0] == KEYS
    await client.press_data(SysCb(name="full_access").pack())
    assert len(menu_messages(client)) == before + 1 and note not in deleted(client)


async def test_the_language_picker_and_an_admin_get_no_extra_menu(
    client: Chatter, admin: Chatter
) -> None:
    client.auto_lang = None
    await client.say("/start")  # a new person picks the language first
    assert menu_messages(client) == []
    await admin.say("/start")
    await lose_menu(ADMIN_ID)
    before = len(menu_messages(admin))
    await admin.press_data(SysCb(name="full_access").pack())
    assert len(menu_messages(admin)) == before


async def test_after_a_long_silence_a_press_under_a_message_renews_the_menu(
    client: Chatter,
) -> None:
    await client.say("/start")
    *_, old = menu_messages(client)
    await age_menu(USER_ID)
    await client.press_data(SysCb(name="full_access").pack())
    *_, new = menu_messages(client)
    assert new != old and old in deleted(client)


async def test_a_pressed_key_proves_the_menu_is_there(client: Chatter) -> None:
    await client.say("/start")
    before = menu_messages(client)
    await age_menu(USER_ID)
    await client.tap("💎 Полный доступ")
    await client.press_data(SysCb(name="games").pack())
    assert menu_messages(client) == before


async def test_a_typed_text_is_answered_with_the_menu(client: Chatter) -> None:
    await client.say("/start")
    before = len(menu_messages(client))
    await client.say("где меню?")
    assert client.text().startswith("Пользуйся кнопками")
    assert len(menu_messages(client)) == before + 1 and client.menu()[0] == KEYS


async def test_a_link_after_a_long_silence_brings_the_menu(client: Chatter) -> None:
    await client.say("/start")
    before = len(menu_messages(client))
    await age_menu(USER_ID)
    await client.say("/start videos")
    assert len(menu_messages(client)) == before + 1


async def test_no_menu_before_the_language_is_picked(client: Chatter) -> None:
    client.auto_lang = None
    await client.say("/start")
    await client.say("привет")
    await client.press_data(SysCb(name="full_access").pack())
    assert menu_messages(client) == []


async def test_many_pinned_messages_do_not_push_the_menu_out(client: Chatter) -> None:
    await client.say("/start")
    *_, menu = menu_messages(client)
    for message_id in range(5000, 5000 + PINNED_MAX):  # broadcasts with buttons
        await SLOTS.pin(USER_ID, message_id)
    await client.tap("💎 Полный доступ")
    assert menu not in deleted(client)


async def test_of_two_menus_sent_at_once_the_later_one_stays(client: Chatter, bot: Bot) -> None:
    await client.say("/start")
    await carry_menu(bot, USER_ID, 9002)  # /start
    await carry_menu(bot, USER_ID, 9001)  # the background note, sent before it, answered after
    assert await SLOTS.menu(USER_ID) == 9002
    assert 9001 in deleted(client) and 9002 not in deleted(client)


async def test_the_web_version_and_a_group_get_no_extra_menu(client: Chatter, bot: Bot) -> None:
    await client.say("/start")
    before = menu_messages(client)
    token = WEB_USER.set(USER_ID)
    try:
        await client.press_data(SysCb(name="full_access").pack())
        await client.say("привет")
    finally:
        WEB_USER.reset(token)
    group = Message(
        message_id=1,
        date=datetime.now(),
        chat=Chat(id=-5, type="group"),
        from_user=client._user(),
        text="привет",
    )
    await lose_menu(USER_ID)
    await client._feed(message=group)
    assert menu_messages(client) == before
