import asyncio

from aiogram import Bot

from shop_bot.services.broadcast import message_for
from tests.handlers.harness import Chatter, RecordingSession


async def _sent(admin: Chatter) -> list:
    for _ in range(20):  # the broadcast runs in the background
        await asyncio.sleep(0.05)
        if any("Рассылка завершена" in (getattr(c, "text", "") or "") for c in admin.session.calls):
            break
    return [c for c in admin.session.calls if type(c).__name__ == "CopyMessage"]


async def test_each_buyer_gets_the_broadcast_in_their_language(
    admin: Chatter, client: Chatter, dp, bot: Bot
) -> None:
    assert isinstance(bot.session, RecordingSession)
    german = Chatter(dp, bot, bot.session, 2002)
    german.auto_lang = "🇩🇪 Deutsch"
    turkish = Chatter(dp, bot, bot.session, 2003)
    turkish.auto_lang = "🇹🇷 Türkçe"
    for buyer in (client, german, turkish):
        await buyer.say("/start")
    await admin.say("/admin")
    await admin.press("📣 Рассылка")
    await admin.say("Скидка 20%", message_id=501)
    await admin.press("🌐 Текст на другом языке")
    await admin.press("🇩🇪 Deutsch")
    await admin.say("20% Rabatt", message_id=502)
    await admin.press("🌐 Текст на другом языке")
    await admin.press("🇬🇧 English")
    await admin.say("20% off", message_id=503)
    assert "🇩🇪 🇬🇧" in admin.text() or "🇬🇧 🇩🇪" in admin.text()
    await admin.press("🚀 Отправить всем")
    await admin.press("Да, отправить")
    copies = {c.chat_id: c.message_id for c in await _sent(admin)}
    assert copies[client.user_id] == 501  # Russian: the main message
    assert copies[german.user_id] == 502
    assert copies[turkish.user_id] == 503  # no Turkish variant: English


def test_a_language_without_its_variant_gets_english_then_the_main_message() -> None:
    assert message_for("tr", 1, {"en": 3}) == 3
    assert message_for("tr", 1, {}) == 1
    assert message_for(None, 1, {"en": 3}) == 1
    assert message_for("ru", 1, {"en": 3, "de": 2}) == 1


async def test_the_edit_language_is_switched_inside_the_admin_panel(admin: Chatter) -> None:
    await admin.say("/start")
    await admin.say("/admin")
    await admin.press("🎨 Тексты и кнопки")
    admin.auto_lang = None  # the list of languages has «🇷🇺 Русский» too
    assert "🌐 Язык правки: 🇷🇺 Русский" in admin.buttons()
    await admin.press("🌐 Язык правки")
    await admin.press("🇫🇷 Français")
    assert "🌐 Язык правки: 🇫🇷 Français" in admin.buttons()
    assert "🇫🇷 Français" in admin.text()
    await admin.press("Главное меню")
    assert "Bienvenue" in admin.text()  # the screen's French text, as the admin will edit it


async def test_product_name_and_description_are_translated(
    admin: Chatter, client: Chatter, dp, bot: Bot
) -> None:
    assert isinstance(bot.session, RecordingSession)
    german = Chatter(dp, bot, bot.session, 2002)
    german.auto_lang = "🇩🇪 Deutsch"
    english = Chatter(dp, bot, bot.session, 2004)
    english.auto_lang = "🇬🇧 English"
    admin.auto_lang = "🇩🇪 Deutsch"  # the admin's language is the one they edit in
    await admin.say("/start")
    await admin.say("/admin")
    await admin.press("📦 Товары")
    await admin.press("Товар 1")
    assert "своего перевода пока нет" in admin.text()
    await admin.press("✏️ Название")
    assert "🇩🇪 Deutsch" in admin.text()
    await admin.say("Schlüssel")
    await admin.press("📝 Описание")
    await admin.say("Ein guter Schlüssel")
    assert admin.text().startswith("Schlüssel")
    assert "Ein guter Schlüssel" in admin.text()

    await german.say("/start")
    await german.press("🛍 Katalog")
    await german.press("Schlüssel — $1")
    assert "Ein guter Schlüssel" in german.text()
    await client.say("/start")  # the Russian base is never replaced by a translation
    await client.press(client.buttons()[0])
    assert "Товар 1 — $1" in client.buttons()
    await english.say("/start")  # English was filled in by the machine translation
    await english.press(english.buttons()[0])
    assert "en: Schlüssel — $1" in english.buttons()
