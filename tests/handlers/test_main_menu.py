"""The main menu under the chat: every key, the archive (empty state, pages), the support screen."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.handlers.user.archive import PER_PAGE
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.services.live_screen import SLOTS
from tests.handlers.harness import ADMIN_ID, USER_ID, Chatter
from tests.handlers.video_helpers import give_links

MANAGER = "https://t.me/lbwssupport"
EMPTY = "У тебя пока нет личного архива. Купи первое видео — и он создастся автоматически."


async def test_full_access_is_a_placeholder_with_a_way_back(client: Chatter) -> None:
    await client.say("/start")
    await client.tap("💎 Полный доступ")
    assert client.text() == "💎 Полный доступ\n\nСкоро здесь появятся тарифы."
    assert client.buttons() == ["Назад"]
    await client.press("Назад")
    assert client.menu()[0] == ["🎬 Купить видео", "🍀 Зона удачи"]


async def test_luck_zone_opens_the_games_screen(client: Chatter) -> None:
    await client.say("/start")
    await client.tap("🍀 Зона удачи")
    assert client.text().startswith("🎡 Колесо удачи")


async def test_language_key_opens_the_picker_and_the_menu_returns(client: Chatter) -> None:
    await client.say("/start")
    client.auto_lang = None
    await client.tap("🌐 Язык")
    assert "🇬🇧 English" in client.buttons() and "🇷🇺 Русский" in client.buttons()
    await client.press("🇷🇺 Русский")
    assert client.menu()[2] == ["🌐 Язык", "💬 Поддержка"]


async def test_the_key_of_another_language_still_works(client: Chatter) -> None:
    client.auto_lang = "🇩🇪 Deutsch"
    await client.say("/start")
    assert "💎 Voller Zugang" in client.menu()[1]
    await client.say("💎 Полный доступ")  # a keyboard shown before the language was changed
    assert client.text().startswith("💎 Voller Zugang")


async def test_the_admin_gets_the_panel_key_and_a_client_does_not(
    client: Chatter, admin: Chatter
) -> None:
    await client.say("/start")
    await admin.say("/start")
    assert client.menu()[-1] != ["⚙️ Админка"]
    assert admin.menu()[-1] == ["⚙️ Админка"] and len(admin.menu()) == 4


async def test_the_archive_is_empty_before_a_video(client: Chatter) -> None:
    await client.say("/start")
    await client.tap("📂 Мой архив")
    assert client.text() == f"📂 Мой архив\n\n{EMPTY}"
    assert client.rich() == f"<h3>📂 Мой архив</h3><blockquote>{EMPTY}</blockquote>"
    assert client.buttons() == ["🔄 Обновить", "Назад"]
    assert client.markup().inline_keyboard[0][0].style == "primary"


async def test_the_archive_lists_the_links_newest_first(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await client.say("/start")
    await give_links(sessionmaker, USER_ID, ["https://mega.nz/file/a", "https://mega.nz/file/b"])
    await client.tap("📂 Мой архив")
    assert client.text() == (
        "📂 Мой архив\n\nВидео получено: 2\n\n2. https://mega.nz/file/b\n1. https://mega.nz/file/a"
    )
    assert client.buttons() == ["🔄 Обновить", "Назад"]  # one page: no pager
    await give_links(sessionmaker, USER_ID, ["https://mega.nz/file/c"])
    await client.press("🔄 Обновить")
    assert "Видео получено: 3" in client.text() and "3. https://mega.nz/file/c" in client.text()


async def test_a_long_archive_is_paged_and_refresh_keeps_the_page(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await client.say("/start")
    links = [f"https://mega.nz/file/{n:03d}" for n in range(1, PER_PAGE + 4)]
    await give_links(sessionmaker, USER_ID, links)
    await client.tap("📂 Мой архив")
    total = len(links)
    lines = client.text().splitlines()
    assert lines[2] == f"Видео получено: {total}"
    assert lines[4] == f"{total}. {links[-1]}" and len(lines) == 4 + PER_PAGE
    assert "1 / 2" in client.buttons()
    await client.press("▶️")
    assert client.text().splitlines()[4:] == [
        f"{total - PER_PAGE - i}. {links[-PER_PAGE - 1 - i]}" for i in range(total - PER_PAGE)
    ]
    assert "2 / 2" in client.buttons()
    await client.press("🔄 Обновить")
    assert "2 / 2" in client.buttons()
    assert len(client.text()) < 4096


async def test_support_is_a_link_to_the_manager_with_a_way_back(client: Chatter) -> None:
    await client.say("/start")
    await client.tap("💬 Поддержка")
    assert client.text() == "💬 Поддержка\n\nЕсть вопрос или проблема? Напиши нашему менеджеру."
    assert client.buttons() == ["✉️ Написать менеджеру", "Назад"]
    assert client.markup().inline_keyboard[0][0].url == MANAGER
    assert client.markup().inline_keyboard[0][0].style == "primary"
    await client.press("Назад")
    assert client.menu()[0] == ["🎬 Купить видео", "🍀 Зона удачи"]


async def test_a_message_sent_to_support_is_not_taken_for_a_question(client: Chatter) -> None:
    await client.say("/start")
    await client.tap("💬 Поддержка")
    await client.say("Не пришло видео")
    assert client.text() == "Пользуйся кнопками под сообщениями или нажми /start."


async def test_old_support_buttons_open_the_manager_screen_instead_of_an_alert(
    client: Chatter,
) -> None:
    await client.say("/start")
    for name in ("support_write", "support_history", "support_confirm", "support_file"):
        await client.press_data(SysCb(name=name).pack())  # a button under an old support message
        assert client.text().startswith("💬 Поддержка\n\nЕсть вопрос или проблема?")
        assert client.markup().inline_keyboard[0][0].url == MANAGER
        assert not any(client.alerts())  # no popup


async def test_an_old_support_link_is_a_plain_start(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await client.say("/start support_5")
    async with sessionmaker() as session:
        user = await session.get(User, USER_ID)
        assert user is not None and user.source is None


async def test_the_main_menu_says_its_one_line_as_plain_text(client: Chatter) -> None:
    await client.say("/start")
    await client.say("/start")
    assert client.rich() == "<p>Выбери раздел в меню внизу.</p>"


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
    assert client.menu()[0] == ["🎬 Купить видео", "🍀 Зона удачи"]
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
