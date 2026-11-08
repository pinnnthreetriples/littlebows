from shop_bot.db.models.invoices import Invoice
from shop_bot.repos.uow import Uow
from shop_bot.services.commands import setup_commands
from shop_bot.services.fulfil import complete
from tests.handlers.harness import ADMIN_ID, USER_ID, Chatter


def _sent_to(chatter: Chatter, chat_id: int) -> list[str]:
    return [
        c.text or ""
        for c in chatter.session.calls
        if type(c).__name__ == "SendMessage" and c.chat_id == chat_id
    ]


async def test_start_shows_main_menu(client: Chatter) -> None:
    await client.say("/start")
    assert client.menu() == [
        ["🎬 Купить видео", "🍀 Зона удачи"],
        ["📂МОЙ АРХИВ📂", "💎 Полный доступ"],
        ["🌐 EN / RU", "💬 Поддержка"],
    ]
    assert client.buttons() == []  # the menu is under the chat, not under the message


async def test_client_does_not_see_edit_row(client: Chatter, admin: Chatter) -> None:
    await client.say("/start")
    assert "🔘 Кнопки" not in client.buttons()
    await admin.say("/start")
    assert "🔘 Кнопки" in admin.buttons()
    assert admin.menu()[-1] == ["⚙️ Админка"] and client.menu()[-1] != ["⚙️ Админка"]


async def test_word_start_opens_main_menu(client: Chatter) -> None:
    await client.say("Начать")
    assert "🎬 Купить видео" in client.menu()[0]


async def test_commands_menu_differs_for_admins(bot, config) -> None:
    await setup_commands(bot, config)
    calls = [c for c in bot.session.calls if type(c).__name__ == "SetMyCommands"]
    everyone = [c for c in calls if c.scope.type == "default" and c.language_code is None]
    admins = [c for c in calls if c.scope.type == "chat"]
    assert [c.command for c in everyone[0].commands] == ["start"]
    assert [c.command for c in admins[0].commands] == ["start", "admin"]
    german = next(c for c in calls if c.language_code == "de")
    assert german.commands[0].description == "🏠 Neu starten"
    german_admin = next(c for c in admins if c.language_code == "de")  # a chat menu beats default
    assert [c.description for c in german_admin.commands] == ["🏠 Neu starten", "⚙️ Админка"]


async def test_unknown_message_gets_hint(client: Chatter, admin: Chatter, sessionmaker) -> None:
    async with sessionmaker() as session:
        user, _ = await Uow(session).users.touch(USER_ID, "tester", "Тест", None)
        user.captcha_verified = True
        await session.commit()
    await client.say("привет")
    assert any("нажмите /start" in t for t in _sent_to(client, USER_ID))
    await admin.say("🔥")
    assert any("Админка" in t for t in _sent_to(admin, ADMIN_ID))


async def test_many_videos_that_do_not_fit_a_message_are_sent_as_a_file(
    client: Chatter, sessionmaker, bot, config
) -> None:
    links = [
        f"https://mega.nz/file/{n:03d}{'x' * 60}" for n in range(100)
    ]  # about 7 000 characters
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.videos.add_links(links)
        await uow.users.touch(USER_ID, "tester", "Тест", None)
        invoice = Invoice(
            user_id=USER_ID, kind="video", item=100, method="stars", status="paid", cents=1, stars=1
        )
        await uow.invoices.add(invoice)
        await uow.commit()
        assert await complete(uow, bot, config, invoice.id)
    assert "отдельным файлом" in _sent_to(client, USER_ID)[-1]
    documents = [
        c.document.data.decode() for c in client.session.calls if type(c).__name__ == "SendDocument"
    ]
    assert len(documents) == 1 and sorted(documents[0].splitlines()) == sorted(links)
