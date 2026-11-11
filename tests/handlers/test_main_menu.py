"""The main menu under the chat: every key, the archive (empty state, pages), the support message."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.handlers.user.archive import PER_PAGE
from shop_bot.repos.uow import Uow
from shop_bot.services.support_dispatch import dispatch_once
from tests.handlers.harness import ADMIN_ID, USER_ID, Chatter
from tests.handlers.video_helpers import give_links

EMPTY = "У тебя пока нет личного архива. Купи первое видео — и он создастся автоматически."


def _calls(chatter: Chatter, name: str, chat_id: int) -> list:
    return [
        c
        for c in chatter.session.calls
        if type(c).__name__ == name and getattr(c, "chat_id", None) == chat_id
    ]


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
    assert client.text().startswith("🎰 Испытай удачу")


async def test_language_key_opens_the_picker_and_the_menu_returns(client: Chatter) -> None:
    await client.say("/start")
    client.auto_lang = None
    await client.tap("🌐 EN / RU")
    assert "🇬🇧 English" in client.buttons() and "🇷🇺 Русский" in client.buttons()
    await client.press("🇷🇺 Русский")
    assert client.menu()[2] == ["🌐 EN / RU", "💬 Поддержка"]


async def test_a_key_works_in_the_middle_of_another_step(client: Chatter) -> None:
    await client.say("/start")
    await client.tap("💬 Поддержка")  # the next message would be a question
    await client.tap("💎 Полный доступ")
    assert client.text().startswith("💎 Полный доступ")
    await client.say("просто текст")
    assert not _calls(client, "CopyMessage", ADMIN_ID)  # it was not taken for a question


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
    await client.tap("📂МОЙ АРХИВ📂")
    assert client.text() == f"📂МОЙ АРХИВ📂\n\n{EMPTY}"
    assert client.buttons() == ["🔄 Обновить", "Назад"]


async def test_the_archive_lists_the_links_newest_first(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await client.say("/start")
    await give_links(sessionmaker, USER_ID, ["https://mega.nz/file/a", "https://mega.nz/file/b"])
    await client.tap("📂МОЙ АРХИВ📂")
    assert client.text() == (
        "📂МОЙ АРХИВ📂\n\nВидео получено: 2\n\n2. https://mega.nz/file/b\n1. https://mega.nz/file/a"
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
    await client.tap("📂МОЙ АРХИВ📂")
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


async def test_the_support_message_goes_to_the_admins(
    client: Chatter,
    admin: Chatter,
    sessionmaker: async_sessionmaker,
    config,
) -> None:
    await client.say("/start")
    await client.tap("💬 Поддержка")
    assert "✍️ Задать вопрос" in client.buttons()
    await client.press("✍️ Задать вопрос")
    await client.say("Не пришло видео", message_id=77)
    assert client.text().startswith("✅ Сообщение сохранено")
    assert "✅ Готово" in client.buttons()
    await dispatch_once(client.bot, sessionmaker, config)
    header = _calls(client, "SendMessage", ADMIN_ID)[-1]
    assert "tester" in (header.text or "") and "Не пришло видео" in (header.text or "")
    assert "support_" in header.reply_markup.inline_keyboard[0][0].url
    await client.say("ещё текст", message_id=78)
    async with sessionmaker() as session:
        uow = Uow(session)
        thread = await uow.support.thread_for_user(USER_ID)
        messages = await uow.support.history(thread.id, client=True)
        assert [row.text for row in messages] == ["ещё текст", "Не пришло видео"]
    await client.press("✅ Готово")
    assert "Не пришло видео" in client.text()


async def test_a_photo_is_a_support_message_too(
    client: Chatter,
    sessionmaker: async_sessionmaker,
) -> None:
    await client.say("/start")
    await client.tap("💬 Поддержка")
    await client.press("✍️ Задать вопрос")
    await client.send_photo("p1")
    async with sessionmaker() as session:
        uow = Uow(session)
        thread = await uow.support.thread_for_user(USER_ID)
        (row,) = await uow.support.history(thread.id, client=True)
        (attachment,) = await uow.support.attachments(row.id)
        assert attachment.file_id == "p1"


async def test_support_can_be_cancelled(client: Chatter) -> None:
    await client.say("/start")
    await client.tap("💬 Поддержка")
    await client.press("✍️ Задать вопрос")
    await client.say("/cancel")
    assert client.text().startswith("Добро пожаловать")
    await client.say("текст после отмены")
    assert not _calls(client, "CopyMessage", ADMIN_ID)


async def test_support_back_button_leaves_the_state(client: Chatter) -> None:
    await client.say("/start")
    await client.tap("💬 Поддержка")
    await client.press("✍️ Задать вопрос")
    await client.press("Отмена")
    assert "✍️ Задать вопрос" in client.buttons()
    await client.say("текст после возврата")
    assert not _calls(client, "CopyMessage", ADMIN_ID)
