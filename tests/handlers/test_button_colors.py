from datetime import datetime

from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import EditMessageText, SendMessage
from aiogram.types import Chat, Message, MessageEntity, Sticker, User

from shop_bot.repos.uow import Uow
from tests.handlers.harness import Chatter

EMOJI_ID = "5368324170671202286"


def _button(chatter: Chatter, label: str):
    for row in chatter.markup().inline_keyboard:
        for button in row:
            if button.text.startswith(label):
                return button
    raise AssertionError(f"{label} не найдена")


async def _open_catalog(chatter: Chatter) -> None:
    await chatter.say("/start")
    await chatter.press("🛍 Каталог товаров")


async def _open_product_admin(admin: Chatter, name: str) -> None:
    await admin.say("/admin")
    await admin.press("📦 Товары")
    await admin.press(name)


async def test_each_product_gets_own_color_and_icon(admin: Chatter, client: Chatter) -> None:
    await _open_product_admin(admin, "Товар 2")
    await admin.press("🎨 Цвет кнопки")
    await admin.press("красная")
    await admin.press("😀 Иконка кнопки")
    emoji = MessageEntity(type="custom_emoji", offset=0, length=2, custom_emoji_id=EMOJI_ID)
    await admin.say("🔥", entities=[emoji])
    await _open_catalog(client)
    second, first = _button(client, "Товар 2"), _button(client, "Товар 1 ")
    assert (second.style, second.icon_custom_emoji_id) == ("danger", EMOJI_ID)
    assert first.style is None


async def test_list_color_applies_where_item_has_none(admin: Chatter, client: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("🎨 Тексты и кнопки")
    await admin.press("Каталог товаров")
    await admin.press("🔘 Кнопки экрана")
    await admin.press("⚙️ Все товары в списке")
    await admin.press("синяя")
    await _open_product_admin(admin, "Товар 2")
    await admin.press("🎨 Цвет кнопки")
    await admin.press("красная")
    await _open_catalog(client)
    assert _button(client, "Товар 1 ").style == "primary"
    assert _button(client, "Товар 2").style == "danger"


async def test_slot_card_links_to_list_colors(admin: Chatter) -> None:
    await _open_catalog(admin)
    await admin.press("🔘 Кнопки")
    await admin.press("🧩 1. Список товаров")
    await admin.press("🎨 Цвет и иконка этого списка")
    assert admin.text().startswith("Все товары в списке")


async def test_screen_still_sent_when_telegram_rejects_icons(client: Chatter, sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("look_icon:items", EMOJI_ID)
        await uow.commit()
    original = client.session.make_request

    async def picky(bot, method, timeout=None):
        markup = getattr(method, "reply_markup", None)
        has_icon = markup and any(b.icon_custom_emoji_id for r in markup.inline_keyboard for b in r)
        if isinstance(method, SendMessage | EditMessageText) and has_icon:
            raise TelegramBadRequest(method=method, message="custom emoji not allowed")
        return await original(bot, method, timeout)

    client.session.make_request = picky  # type: ignore[method-assign]
    await _open_catalog(client)
    assert _button(client, "Товар 1 ").icon_custom_emoji_id is None


async def test_arrows_edited_separately(admin: Chatter, client: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("🎨 Тексты и кнопки")
    await admin.press("Каталог товаров")
    await admin.press("🔘 Кнопки экрана")
    await admin.press("⚙️ Стрелка вправо")
    await admin.press("✏️ Текст кнопки")
    await admin.say("Дальше ➡️")
    await admin.press("зелёная")
    await admin.press("⬅️ К кнопкам экрана")
    assert admin.text().startswith("Кнопки экрана «Каталог товаров»")
    await _open_catalog(client)
    forward, back = _button(client, "Дальше ➡️"), _button(client, "◀️")
    assert forward.style == "success"
    assert back.style is None
    await client.press("Дальше ➡️")
    assert "2 / 2" in client.buttons()


async def test_old_pager_look_still_applies(client: Chatter, sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("look_style:pager", "primary")
        await uow.commit()
    await _open_catalog(client)
    assert _button(client, "◀️").style == "primary"
    assert _button(client, "1 / 2").style == "primary"


async def test_arrow_with_icon_hides_plain_arrow(client: Chatter, sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("look_icon:pager_next", EMOJI_ID)
        await uow.commit()
    await _open_catalog(client)
    row = client.markup().inline_keyboard[8]
    assert row[2].icon_custom_emoji_id == EMOJI_ID
    assert row[2].text == "ㅤ"
    assert row[0].text == "◀️"


async def test_list_color_kept_after_admin_edit(admin: Chatter, sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("look_style:items", "primary")
        await uow.commit()
    await _open_catalog(admin)
    await admin.press("✏️ Текст")
    await admin.say("Новый текст")
    await admin.press("✅ Сохранить")
    assert _button(admin, "Товар 1 ").style == "primary"
    await admin.press("⚙️ Ещё")
    await admin.press("👁 Открыть как клиент")
    assert _button(admin, "Товар 1 ").style == "primary"


async def test_icon_from_custom_emoji_sticker(admin: Chatter, sessionmaker) -> None:
    await _open_catalog(admin)
    await admin.press("🔘 Кнопки")
    await admin.press("🧩 1. Список товаров")
    await admin.press("🎨 Цвет и иконка этого списка")
    await admin.press("😀 Иконка")
    sticker = Sticker(
        file_id="s",
        file_unique_id="s",
        type="custom_emoji",
        width=1,
        height=1,
        is_animated=False,
        is_video=False,
        custom_emoji_id=EMOJI_ID,
    )
    message = Message(
        message_id=2,
        date=datetime.now(),
        chat=Chat(id=admin.user_id, type="private"),
        from_user=User(id=admin.user_id, is_bot=False, first_name="A"),
        sticker=sticker,
    )
    await admin._feed(message=message)
    async with sessionmaker() as session:
        assert await Uow(session).settings.get("look_icon:items") == EMOJI_ID
