import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services import translate
from tests.handlers.harness import Chatter


async def _main(maker: async_sessionmaker):
    async with maker() as session:
        screen = await Uow(session).screens.get("main")
        assert screen is not None
        return screen


def _toasts(admin: Chatter) -> list[str]:
    return [
        getattr(call, "text", "") or ""
        for call in admin.session.calls
        if type(call).__name__ == "AnswerCallbackQuery"
    ]


async def _edit_main_text(admin: Chatter, text: str) -> None:
    await admin.say("/start")
    await admin.press("✏️ Текст")
    await admin.say(text)
    await admin.press("✅ Сохранить")


async def test_a_russian_text_is_translated_into_every_language_after_the_save(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _edit_main_text(admin, "Привет, мир")
    assert "Сохранено. Переводы обновляются…" in _toasts(admin)
    assert (await _main(sessionmaker)).text == "Привет, мир"  # saved at once
    await translate.drain()
    texts = (await _main(sessionmaker)).texts
    assert texts["de"]["text"] == "de: Привет, мир"
    assert texts["ar"]["text"] == "ar: Привет, мир"
    assert len(texts) == 11


async def test_a_translation_that_fails_does_not_block_the_save(
    admin: Chatter, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def down(*_args: object) -> str:
        raise translate.TranslateError("down")

    monkeypatch.setattr(translate, "_request", down)
    monkeypatch.setattr(translate, "RETRY_PAUSE", 0.0)
    await _edit_main_text(admin, "Текст при сломанном переводчике")
    await translate.drain()
    assert (await _main(sessionmaker)).text == "Текст при сломанном переводчике"
    assert "Текст при сломанном переводчике" in admin.text()


async def test_a_button_label_is_translated_after_the_save(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/start")
    await admin.press("🔘 Кнопки")
    await admin.press("3. 💬 Поддержка")
    await admin.press("✏️ Текст")
    await admin.say("❓ Справка")
    await translate.drain()
    button = next(b for b in (await _main(sessionmaker)).buttons if b.action == "screen:support")
    assert button.text == "❓ Справка"
    assert button.texts["de"] == "❓ de: Справка"


async def test_an_own_translation_survives_translate_everything_again(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    admin.auto_lang = "🇬🇧 English"
    await _edit_main_text(admin, "My own English")
    assert "Сохранено" in _toasts(admin)  # not the Russian text: nothing is translated
    await admin.say("/admin")
    await admin.press("🎨 Тексты и кнопки")
    await admin.press("🌐 Перевести всё заново")
    assert "Перевести всё заново?" in admin.text()
    await admin.press("✅ Перевести")
    assert "Переводы обновляются" in admin.text()
    await translate.drain()
    report = [
        c.text
        for c in admin.session.calls
        if "Переводы обновлены" in (getattr(c, "text", "") or "")
    ]
    assert report and "Не удалось: 0" in report[-1]
    texts = (await _main(sessionmaker)).texts
    assert texts["en"]["text"] == "My own English"
    assert texts["de"]["text"].startswith("de: ")


async def test_a_broadcast_gets_machine_translated_variants_but_keeps_the_own_ones(
    admin: Chatter,
) -> None:
    await admin.say("/admin")
    await admin.press("📣 Рассылка")
    await admin.press("📨 Разовая рассылка")
    await admin.say("Скидка 20%", message_id=501)
    await admin.press("🌐 Текст на другом языке")
    await admin.press("🇩🇪 Deutsch")
    await admin.say("20% Rabatt", message_id=502)
    await admin.press("🌐 Перевести автоматически")
    sent = [c.text for c in admin.session.calls if type(c).__name__ == "SendMessage"]
    assert "fr: Скидка 20%" in sent
    assert "de: Скидка 20%" not in sent  # the German variant is the admin's own
    assert "🇫🇷" in admin.text() and "🇹🇷" in admin.text()
