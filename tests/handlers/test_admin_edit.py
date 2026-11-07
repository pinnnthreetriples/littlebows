from aiogram.exceptions import TelegramBadRequest
from aiogram.types import MessageEntity
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from tests.handlers.harness import Chatter


async def _main_screen(maker: async_sessionmaker):
    async with maker() as session:
        screen = await Uow(session).screens.get("main")
        assert screen is not None
        return screen


async def _open_main(admin: Chatter) -> None:
    await admin.say("/start")


async def test_client_cannot_open_admin(client: Chatter) -> None:
    await client.say("/start")
    await client.say("/admin")
    assert "🧾 Заказы" not in client.buttons()
    assert "нажмите /start" in client.text()


async def test_text_edit_keeps_premium_emoji_after_preview(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open_main(admin)
    await admin.press("✏️ Текст")
    emoji = MessageEntity(
        type="custom_emoji", offset=0, length=2, custom_emoji_id="5368324170671202286"
    )
    await admin.say("🔥 Новый текст", entities=[emoji])
    assert admin.text().startswith("Предпросмотр")
    assert (await _main_screen(sessionmaker)).text != "🔥 Новый текст"
    await admin.press("✅ Сохранить")
    screen = await _main_screen(sessionmaker)
    assert screen.text == "🔥 Новый текст"
    assert screen.entities[0]["custom_emoji_id"] == "5368324170671202286"


async def test_text_button_sends_current_text_to_copy(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open_main(admin)
    await admin.press("✏️ Текст")
    current = await _main_screen(sessionmaker)
    sent = [c for c in admin.session.calls if type(c).__name__ == "SendMessage"]
    assert sent[-2].text == current.text
    assert "скопируйте" in admin.text()
    assert "Отмена" in admin.buttons()


async def test_button_text_prompt_sends_current_label(admin: Chatter) -> None:
    await _open_main(admin)
    await admin.press("🔘 Кнопки")
    await admin.press("3. 💬 Поддержка")
    await admin.press("✏️ Текст")
    sent = [c for c in admin.session.calls if type(c).__name__ == "SendMessage"]
    assert sent[-2].text == "💬 Поддержка"
    assert "скопируйте" in admin.text()


def _deleted(chatter: Chatter) -> list[int]:
    return [c.message_id for c in chatter.session.calls if type(c).__name__ == "DeleteMessage"]


def _copy_id(chatter: Chatter) -> int:
    """The message with the current text, sent just before the prompt."""
    sent = [c for c in chatter.session.calls if type(c).__name__ == "SendMessage"]
    return chatter.session.sent_ids[id(sent[-2])]


async def test_copy_message_is_removed_after_cancel_and_after_input(admin: Chatter) -> None:
    await _open_main(admin)
    await admin.press("✏️ Текст")
    copy = _copy_id(admin)
    assert copy not in _deleted(admin)
    await admin.press("Отмена")
    assert copy in _deleted(admin)
    await admin.press("🔘 Кнопки")
    await admin.press("3. 💬 Поддержка")
    await admin.press("✏️ Текст")
    copy = _copy_id(admin)
    assert copy not in _deleted(admin)
    await admin.say("Справка")
    assert copy in _deleted(admin)


async def test_typed_value_is_deleted_and_panel_edited_in_place(admin: Chatter) -> None:
    await _open_main(admin)
    await admin.press("✏️ Текст")
    sent = [c for c in admin.session.calls if type(c).__name__ == "SendMessage"]
    prompt = admin.session.sent_ids[id(sent[-1])]
    deleted = _deleted(admin).count(1)
    await admin.say("Новый текст")
    assert _deleted(admin).count(1) == deleted + 1
    edits = [c for c in admin.session.calls if type(c).__name__ == "EditMessageText"]
    assert edits[-1].message_id == prompt
    assert admin.last.message_id == prompt
    assert admin.text().startswith("Предпросмотр")


async def test_undo_restores_previous_text(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    original = (await _main_screen(sessionmaker)).text
    await _open_main(admin)
    await admin.press("✏️ Текст")
    await admin.say("Временный текст")
    await admin.press("✅ Сохранить")
    await admin.press("⚙️ Ещё")
    await admin.press("↩️ Вернуть прошлую версию")
    assert (await _main_screen(sessionmaker)).text == original


async def test_too_long_caption_is_rejected(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open_main(admin)
    await admin.press("🖼 Фото")
    await admin.send_photo("photo-1")
    await admin.press("✅ Сохранить")
    await admin.press("✏️ Текст")
    await admin.say("а" * 1100)
    sent = [c.text for c in admin.session.calls if type(c).__name__ == "SendMessage"]
    assert any("Сократите на 76" in (t or "") for t in sent)
    assert (await _main_screen(sessionmaker)).photo_file_id == "photo-1"


async def test_button_color_link_and_delete(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open_main(admin)
    await admin.press("🔘 Кнопки")
    await admin.press("3. 💬 Поддержка")
    await admin.press("🎨 Цвет")
    await admin.press("красная")
    await admin.press("🔗 Действие")
    await admin.press("🔗 Ссылка")
    await admin.say("@new_admin")
    screen = await _main_screen(sessionmaker)
    button = next(b for b in screen.buttons if b.text == "💬 Поддержка")
    assert (button.style, button.action) == ("danger", "url:https://t.me/new_admin")
    await admin.press("🗑 Удалить")
    await admin.press("Да, удалить")
    assert all(b.text != "💬 Поддержка" for b in (await _main_screen(sessionmaker)).buttons)


async def test_added_button_appears_for_client(
    admin: Chatter, client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open_main(admin)
    await admin.press("🔘 Кнопки")
    await admin.press("➕ Добавить кнопку")
    await admin.press("✏️ Текст")
    await admin.say("Акции")
    await client.say("/start")
    assert "Акции" in [key for row in client.menu() for key in row]


async def test_edit_rows_toggle_from_admin_menu(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("🎨 Тексты и кнопки")
    await admin.press("✏️ Правка прямо на экранах: вкл")
    assert "✏️ Правка прямо на экранах: выкл" in admin.buttons()
    await admin.say("/start")
    assert "🔘 Кнопки" not in admin.buttons()


async def test_admin_panel_is_separate_with_summary(admin: Chatter) -> None:
    await admin.say("/start")
    keyboards = [c.reply_markup for c in admin.session.calls if type(c).__name__ == "SendMessage"]
    assert any(getattr(k, "keyboard", None) for k in keyboards)
    await admin.say("⚙️ Админка")
    assert admin.text().startswith("⚙️ Админка магазина")
    assert "👥 Пользователей: 1" in admin.text()
    assert {"🍀 Зона удачи", "👥 Пользователи", "⚙️ Настройки"} <= set(admin.buttons())
    await admin.press("🍀 Зона удачи")
    await admin.press("🏠 Админка")
    assert admin.text().startswith("⚙️ Админка магазина")
    await admin.press("🏠 Открыть магазин")
    assert admin.text().startswith("Добро пожаловать") and "✏️ Текст" in admin.buttons()


async def test_screen_hub_groups_text_photo_and_buttons(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("🎨 Тексты и кнопки")
    await admin.press("Мой архив")
    assert admin.text().startswith("Экран «Мой архив»")
    assert {"✏️ Текст", "🖼 Картинка", "🔘 Кнопки экрана"} <= set(admin.buttons())
    await admin.press("🔘 Кнопки экрана")
    assert "⚙️ Стрелка вправо" in admin.buttons()  # a button the bot builds itself
    await admin.press("⚙️ Стрелка вправо")
    await admin.press("⬅️ К кнопкам экрана")
    assert admin.text().startswith("Кнопки экрана «Мой архив»")


async def test_screen_text_can_be_removed(admin: Chatter, client: Chatter, sessionmaker) -> None:
    await admin.say("/start")
    await admin.press("✏️ Текст")
    await admin.press("🧹 Убрать текст")
    async with sessionmaker() as session:
        screen = await Uow(session).screens.get("main")
        assert screen is not None and screen.text == ""
    await client.say("/start")
    assert client.text() == "⠀"
    assert client.menu()[0][0] == "🎬 Купить видео"


async def test_dash_clears_text_after_preview(admin: Chatter, sessionmaker) -> None:
    await _open_main(admin)
    await admin.press("✏️ Текст")
    await admin.say("-")
    await admin.press("✅ Сохранить")
    assert (await _main_screen(sessionmaker)).text == ""


async def test_removed_text_survives_telegram_refusal(admin: Chatter, sessionmaker) -> None:
    original = admin.session.make_request

    async def strict(bot, method, timeout=None):
        if getattr(method, "text", None) == "⠀":
            raise TelegramBadRequest(method=method, message="Bad Request: MESSAGE_EMPTY")
        return await original(bot, method, timeout)

    admin.session.make_request = strict  # type: ignore[method-assign]
    await admin.say("/start")
    await admin.press("✏️ Текст")
    await admin.press("🧹 Убрать текст")
    assert admin.text() == "·"
    assert "✏️ Текст" in admin.buttons()
    async with sessionmaker() as session:
        screen = await Uow(session).screens.get("main")
        assert screen is not None and screen.text == ""


async def _support_button(maker: async_sessionmaker):
    screen = await _main_screen(maker)
    return next(b for b in screen.buttons if b.text == "💬 Поддержка")


async def test_button_can_open_existing_and_new_screen(
    admin: Chatter, client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open_main(admin)
    await admin.press("🔘 Кнопки")
    await admin.press("3. 💬 Поддержка")
    await admin.press("🔗 Действие")
    await admin.press("⚙️ Действие бота")
    await admin.press("Мой архив")
    button = await _support_button(sessionmaker)
    assert button.action == "sys:archive"
    await admin.press("🔗 Действие")
    await admin.press("📄 Открыть экран")
    await admin.press("➕ Новый экран")
    button = await _support_button(sessionmaker)
    key = button.action.removeprefix("screen:")
    async with sessionmaker() as session:
        new = await Uow(session).screens.get(key)
    assert new is not None and new.title == "Поддержка"
    await client.say("/start")
    await client.tap("💬 Поддержка")
    assert client.text() == "Поддержка" and "⬅️ Назад" in client.buttons()
    await client.press("⬅️ Назад")
    assert "💬 Поддержка" in [key for row in client.menu() for key in row]


def _styles(chatter: Chatter) -> dict[str, str | None]:
    markup = chatter.last.reply_markup if chatter.last else None
    return {b.text: b.style for row in markup.inline_keyboard for b in row} if markup else {}


async def test_admin_buttons_are_red_and_shop_buttons_keep_their_look(
    admin: Chatter, client: Chatter
) -> None:
    await admin.say("/admin")
    styles = _styles(admin)
    assert styles["🍀 Зона удачи"] == "danger" and styles["⚙️ Настройки"] == "danger"
    await client.say("/start")
    shop = _styles(client)
    assert "danger" not in shop.values()
    await admin.say("/start")
    styles = _styles(admin)
    assert styles["✏️ Текст"] == "danger"
    assert all(styles[text] == style for text, style in shop.items())


async def test_color_picker_keeps_plain_option_uncoloured(admin: Chatter) -> None:
    await _open_main(admin)
    await admin.press("🔘 Кнопки")
    await admin.press("3. 💬 Поддержка")
    assert _styles(admin)["💬 Поддержка"] is None  # the sample shows the button's real look
    await admin.press("🎨 Цвет")
    styles = _styles(admin)
    assert styles["обычная"] is None and styles["синяя"] == "primary"
    await admin.press("обычная")
    assert _styles(admin)["💬 Поддержка"] is None
