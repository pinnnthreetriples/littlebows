from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import LANGS
from tests.handlers.harness import Chatter


async def _screen(maker: async_sessionmaker, key: str):
    async with maker() as session:
        screen = await Uow(session).screens.get(key)
        assert screen is not None
        return screen


async def _lang_of(maker: async_sessionmaker, user_id: int) -> str | None:
    async with maker() as session:
        user = await Uow(session).users.get(user_id)
        return user.lang if user else None


async def test_first_start_asks_the_language_then_speaks_it(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    client.auto_lang = None
    await client.say("/start")
    assert set(LANGS.values()) <= set(client.buttons())
    await client.press("🇩🇪 Deutsch")
    assert client.text().startswith("👋 Hallo, ")  # a new user is welcomed in the chosen language
    assert "🍀 Glückszone" in client.menu()[0]
    await client.press("Zum Menü")
    assert client.text().startswith("Wähle unten")
    assert await _lang_of(sessionmaker, client.user_id) == "de"

    await client.say("Start")  # the choice is kept: the menu comes in German
    assert "🍀 Glückszone" in client.menu()[0]
    await client.tap("📂 Mein Archiv")
    assert client.text().startswith("📂 Mein Archiv")


async def test_a_later_start_opens_the_menu_in_the_chosen_language(client: Chatter) -> None:
    """«🏠 Главное меню» (/start) brings the menu and its keys back without asking the language
    again; «🌐 Язык» is where it changes."""
    await client.say("/start")  # picks Russian
    client.auto_lang = None
    await client.say("/start")
    assert not set(LANGS.values()) & set(client.buttons())
    assert client.text().startswith("Выбери раздел")
    assert "🌐 Язык" in [key for row in client.menu() for key in row]


async def test_language_is_changed_from_the_menu(client: Chatter) -> None:
    await client.say("/start")  # picks Russian
    client.auto_lang = None
    await client.tap("🌐 Язык")
    await client.press("🇸🇦 العربية")
    assert client.text().startswith("اختر قسمًا")
    assert "🍀 منطقة الحظ" in client.menu()[0]


async def test_admin_edits_the_german_text_without_touching_russian(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    russian = (await _screen(sessionmaker, "main")).text
    admin.auto_lang = "🇩🇪 Deutsch"
    await admin.say("/start")
    await admin.press("✏️ Текст")
    assert "🇩🇪 Deutsch" in admin.text()
    await admin.say("Hallo!")
    await admin.press("✅ Сохранить")
    screen = await _screen(sessionmaker, "main")
    assert screen.text == russian
    assert screen.texts["de"]["text"] == "Hallo!"

    await admin.press("⚙️ Ещё")  # the German undo brings back the German default only
    await admin.press("↩️ Вернуть прошлую версию")
    screen = await _screen(sessionmaker, "main")
    assert screen.texts["de"]["text"].startswith("Wähle unten")
    assert screen.text == russian


async def test_admin_renames_a_button_in_one_language(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    admin.auto_lang = "🇬🇧 English"
    await admin.say("/start")
    await admin.press("🔘 Кнопки")
    await admin.press("3. 💬 Support")
    await admin.press("✏️ Текст")
    await admin.say("💬 Help")
    help_button = next(
        b for b in (await _screen(sessionmaker, "main")).buttons if b.action == "screen:support"
    )
    assert help_button.texts["en"]["text"] == "💬 Help"
    assert help_button.text == "💬 Поддержка"


async def test_a_language_without_its_own_text_falls_back_to_english(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        screen = await Uow(session).screens.get("main")
        assert screen is not None
        screen.texts = {k: v for k, v in screen.texts.items() if k != "pl"}
        await session.commit()
    client.auto_lang = "🇵🇱 Polski"
    await client.say("/start")
    assert client.text().startswith("Choose a section")
    assert "🍀 Strefa szczęścia" in client.menu()[0]  # the Polish button label is still there


async def test_the_picker_asks_in_english_without_a_quote(client: Chatter) -> None:
    client.auto_lang = None
    await client.say("/start")
    assert client.rich() == "<h3>🌐 Choose your language</h3>"  # a title, no quote
