from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.keyboards.callbacks import EditCb
from shop_bot.repos.uow import Uow
from tests.handlers.harness import Chatter


async def _main(maker: async_sessionmaker):
    async with maker() as session:
        screen = await Uow(session).screens.get("main")
        assert screen is not None
        return screen


async def test_photo_goes_through_preview_and_is_saved(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/start")
    await admin.press("🖼 Медиа")
    await admin.send_photo("photo-1")
    assert admin.text().startswith("Предпросмотр")
    assert (await _main(sessionmaker)).photo_file_id is None
    await admin.press("✅ Сохранить")
    assert (await _main(sessionmaker)).photo_file_id == "photo-1"


async def test_cancelled_preview_keeps_the_screen(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    original = (await _main(sessionmaker)).text
    await admin.say("/start")
    await admin.press("✏️ Текст")
    await admin.say("Другой текст")
    await admin.press("✖️ Отмена")
    assert (await _main(sessionmaker)).text == original


async def test_media_can_be_removed_from_the_panel(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/start")
    await admin.press("🖼 Медиа")
    await admin.send_photo("photo-2")
    await admin.press("✅ Сохранить")
    await admin.press("🖼 Медиа")
    await admin.press("🗑 Убрать медиа")
    assert not (await _main(sessionmaker)).photo_file_id


async def test_undo_with_no_earlier_version_says_so(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/start")
    main = await _main(sessionmaker)
    await admin.press_data(EditCb(action="undo", screen_id=main.id).pack())
    assert "Предыдущих версий нет" in "".join(admin.alerts() + [admin.text()])


async def test_saving_new_text_says_translations_are_updating(admin: Chatter) -> None:
    await admin.say("/start")
    await admin.press("✏️ Текст")
    await admin.say("Свежий текст")
    await admin.press("✅ Сохранить")
    assert "Переводы обновляются" in "".join(admin.alerts())


async def test_translate_is_refused_when_auto_translate_is_off(
    admin: Chatter, config: Settings
) -> None:
    config.auto_translate = False
    await admin.say("/admin")
    await admin.press("🎨 Тексты и кнопки")
    await admin.press("🌐 Перевести всё заново")
    assert "Автоперевод выключен" in "".join(admin.alerts() + [admin.text()])


async def test_translate_asks_before_it_runs(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("🎨 Тексты и кнопки")
    await admin.press("🌐 Перевести всё заново")
    assert "✅ Перевести" in admin.buttons()
