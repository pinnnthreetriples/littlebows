from aiogram.types import MessageEntity
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.keyboards.callbacks import EditCb
from shop_bot.repos.uow import Uow
from tests.handlers.harness import Chatter


async def _main(maker: async_sessionmaker):
    async with maker() as session:
        screen = await Uow(session).screens.get("main")
        assert screen is not None
        return screen


async def _support(maker: async_sessionmaker):
    return next(b for b in (await _main(maker)).buttons if b.text == "💬 Поддержка")


async def _support_card(admin: Chatter) -> None:
    await admin.say("/start")
    await admin.press("🔘 Кнопки")
    await admin.press("3. 💬 Поддержка")


async def test_card_of_a_plain_button_shows_action_look_and_place(admin: Chatter) -> None:
    await _support_card(admin)
    text = admin.text()
    assert text.startswith("Кнопка «💬 Поддержка»")
    assert "Цвет: обычная" in text and "Иконка: нет" in text and "Ряд 3, место 2" in text
    assert {"✏️ Текст", "😀 Иконка", "🙈 Скрыть", "🗑 Удалить", "↑ Выше"} <= set(admin.buttons())


async def test_card_of_a_list_slot_can_only_be_moved(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("🎨 Тексты и кнопки")
    await admin.press("Видео: выданы")
    await admin.press("🔘 Кнопки экрана")
    await admin.press("🧩 1. Ещё видео")
    assert "✏️ Текст" not in admin.buttons() and "🗑 Удалить" not in admin.buttons()
    assert {"↑ Выше", "→ Правее", "⬅️ К списку кнопок"} <= set(admin.buttons())
    assert admin.text().startswith("Кнопка «Ещё видео»")


async def test_up_then_down_moves_the_button_between_rows(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _support_card(admin)
    await admin.press("↑ Выше")
    button = await _support(sessionmaker)
    assert (button.row, button.pos) == (1, 1) and "Ряд 2, место 2" in admin.text()
    await admin.press("↓ Ниже")
    button = await _support(sessionmaker)
    assert (button.row, button.pos) == (2, 1)


async def test_left_and_right_move_within_the_row(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _support_card(admin)
    await admin.press("← Левее")
    assert (await _support(sessionmaker)).pos == 0
    await admin.press("→ Правее")
    assert (await _support(sessionmaker)).pos == 1


async def test_split_and_join_change_the_rows(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _support_card(admin)
    await admin.press("⤵️ Отдельным рядом")
    assert (await _support(sessionmaker)).row == 3 and "Ряд 4, место 1" in admin.text()
    await admin.press("⤴️ В ряд выше")
    button = await _support(sessionmaker)
    assert (button.row, button.pos) == (2, 1)


async def test_hide_and_show_toggle_the_button(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _support_card(admin)
    await admin.press("🙈 Скрыть")
    assert (await _support(sessionmaker)).visible is False
    assert "👁 Показать" in admin.buttons()
    await admin.press("👁 Показать")
    assert (await _support(sessionmaker)).visible is True


async def test_premium_icon_is_set_and_removed(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _support_card(admin)
    await admin.press("😀 Иконка")
    await admin.say("не эмодзи")
    assert (await _support(sessionmaker)).icon_emoji_id is None
    emoji = MessageEntity(
        type="custom_emoji", offset=0, length=2, custom_emoji_id="5368324170671202286"
    )
    await admin.say("🔥", entities=[emoji])
    assert (await _support(sessionmaker)).icon_emoji_id == "5368324170671202286"
    assert "Иконка: премиум-эмодзи" in admin.text()
    await admin.press("😀 Иконка")
    await admin.press("Убрать иконку")
    assert (await _support(sessionmaker)).icon_emoji_id is None


async def test_deleted_button_returns_to_the_list(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _support_card(admin)
    await admin.press("🗑 Удалить")
    await admin.press("Да, удалить")
    assert admin.text().startswith("Кнопки экрана")
    assert all(b.text != "💬 Поддержка" for b in (await _main(sessionmaker)).buttons)


async def test_added_button_opens_its_card(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/start")
    await admin.press("🔘 Кнопки")
    await admin.press("➕ Добавить кнопку")
    assert admin.text().startswith("Кнопка «Новая кнопка»")
    assert any(b.text == "Новая кнопка" for b in (await _main(sessionmaker)).buttons)


async def test_button_of_another_screen_is_not_found(admin: Chatter, sessionmaker) -> None:
    await _support_card(admin)
    main = await _main(sessionmaker)
    await admin.press_data(EditCb(action="btn", screen_id=main.id, button_id=999_999).pack())
    assert "Кнопка не найдена" in "".join(admin.alerts() + [admin.text()])
