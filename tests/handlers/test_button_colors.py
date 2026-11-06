from datetime import datetime

from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import EditMessageText, SendMessage
from aiogram.types import Chat, Message, Sticker, User

from shop_bot.db.models.shop import Order
from shop_bot.repos.uow import Uow
from tests.handlers.harness import ADMIN_ID, USER_ID, Chatter

EMOJI_ID = "5368324170671202286"


def _button(chatter: Chatter, label: str):
    for row in chatter.markup().inline_keyboard:
        for button in row:
            if button.text.startswith(label):
                return button
    raise AssertionError(f"{label} не найдена")


async def _open_history(chatter: Chatter, sessionmaker, entries: int = 11) -> None:
    """The order history with `entries` orders: more than one page of ten."""
    await chatter.say("/start")
    async with sessionmaker() as session:
        session.add_all(
            Order(user_id=USER_ID, product_name="Заказ", price_cents=100, total_cents=100)
            for _ in range(entries)
        )
        await session.commit()
    await chatter.press("👤 Профиль")
    await chatter.press("📜 История заказов")


async def _order(sessionmaker) -> None:
    async with sessionmaker() as session:
        session.add(Order(user_id=USER_ID, product_name="Заказ", price_cents=100, total_cents=100))
        await session.commit()


async def _open_orders(chatter: Chatter) -> None:
    await chatter.say("/start")
    await chatter.press("👤 Профиль")
    await chatter.press("📜 История заказов")


async def test_orders_list_color_applies_to_every_order(
    admin: Chatter, client: Chatter, sessionmaker
) -> None:
    await _order(sessionmaker)
    await admin.say("/admin")
    await admin.press("🎨 Тексты и кнопки")
    await admin.press("История заказов")
    await admin.press("🔘 Кнопки экрана")
    await admin.press("⚙️ Заказы в истории")
    await admin.press("синяя")
    await _open_orders(client)
    assert _button(client, "№1").style == "primary"


async def test_slot_card_links_to_list_colors(admin: Chatter, sessionmaker) -> None:
    await _order(sessionmaker)
    await _open_orders(admin)
    await admin.press("🔘 Кнопки")
    await admin.press("🧩 1. Список заказов")
    await admin.press("🎨 Цвет и иконка этого списка")
    assert admin.text().startswith("Заказы в истории")


async def test_screen_still_sent_when_telegram_rejects_icons(client: Chatter, sessionmaker) -> None:
    await _order(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("look_icon:orders", EMOJI_ID)
        await uow.commit()
    original = client.session.make_request

    async def picky(bot, method, timeout=None):
        markup = getattr(method, "reply_markup", None)
        has_icon = markup and any(b.icon_custom_emoji_id for r in markup.inline_keyboard for b in r)
        if isinstance(method, SendMessage | EditMessageText) and has_icon:
            raise TelegramBadRequest(method=method, message="custom emoji not allowed")
        return await original(bot, method, timeout)

    client.session.make_request = picky  # type: ignore[method-assign]
    await _open_orders(client)
    assert _button(client, "№1").icon_custom_emoji_id is None


async def test_arrows_edited_separately(admin: Chatter, client: Chatter, sessionmaker) -> None:
    await admin.say("/admin")
    await admin.press("🎨 Тексты и кнопки")
    await admin.press("История заказов")
    await admin.press("🔘 Кнопки экрана")
    await admin.press("⚙️ Стрелка вправо")
    await admin.press("✏️ Текст кнопки")
    await admin.say("Дальше ➡️")
    await admin.press("зелёная")
    await admin.press("⬅️ К кнопкам экрана")
    assert admin.text().startswith("Кнопки экрана «История заказов»")
    await _open_history(client, sessionmaker)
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
    await _open_history(client, sessionmaker)
    assert _button(client, "◀️").style == "primary"
    assert _button(client, "1 / 2").style == "primary"


async def test_arrow_with_icon_hides_plain_arrow(client: Chatter, sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("look_icon:pager_next", EMOJI_ID)
        await uow.commit()
    await _open_history(client, sessionmaker)
    row = client.markup().inline_keyboard[-2]  # the pager, under the ten orders
    assert row[2].icon_custom_emoji_id == EMOJI_ID
    assert row[2].text == "ㅤ"
    assert row[0].text == "◀️"


async def test_list_color_kept_after_admin_edit(admin: Chatter, sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("look_style:orders", "primary")
        session.add(Order(user_id=ADMIN_ID, product_name="Заказ", price_cents=100, total_cents=100))
        await uow.commit()
    await _open_orders(admin)
    await admin.press("✏️ Текст")
    await admin.say("Новый текст")
    await admin.press("✅ Сохранить")
    assert _button(admin, "№1").style == "primary"
    await admin.press("⚙️ Ещё")
    await admin.press("👁 Открыть как клиент")
    assert _button(admin, "№1").style == "primary"


async def test_icon_from_custom_emoji_sticker(admin: Chatter, sessionmaker) -> None:
    await _order(sessionmaker)
    await _open_orders(admin)
    await admin.press("🔘 Кнопки")
    await admin.press("🧩 1. Список заказов")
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
        assert await Uow(session).settings.get("look_icon:orders") == EMOJI_ID
