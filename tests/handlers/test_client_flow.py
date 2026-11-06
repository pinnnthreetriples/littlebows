from aiogram.types import MessageEntity
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import Order
from shop_bot.repos.uow import Uow
from shop_bot.services.commands import setup_commands
from tests.handlers.harness import ADMIN_ID, USER_ID, Chatter


async def _set_balance(maker: async_sessionmaker, user_id: int, amount: int) -> None:
    async with maker() as session:
        uow = Uow(session)
        user = await uow.users.get(user_id)
        assert user is not None
        user.balance_cents = amount
        await uow.commit()


async def _balance(maker: async_sessionmaker, user_id: int) -> int:
    async with maker() as session:
        user = await Uow(session).users.get(user_id)
        assert user is not None
        return user.balance_cents


def _sent_to(chatter: Chatter, chat_id: int) -> list[str]:
    return [
        c.text or ""
        for c in chatter.session.calls
        if type(c).__name__ == "SendMessage" and c.chat_id == chat_id
    ]


async def test_start_shows_main_menu(client: Chatter) -> None:
    await client.say("/start")
    assert client.buttons() == [
        "🛍 Каталог товаров",
        "🎰 Испытать удачу",
        "👤 Профиль",
        "❓ Помощь",
        "🎬 Купить видео",
    ]


async def test_catalog_pages_and_marks_sold_out(client: Chatter) -> None:
    await client.say("/start")
    await client.press("🛍 Каталог товаров")
    assert "1 / 2" in client.buttons()
    assert "Товар 2 — $2" in client.buttons()
    await client.press("▶️")
    assert "2 / 2" in client.buttons()
    assert any(b.startswith("Товар 12") for b in client.buttons())


async def test_product_card_has_buy_and_back(client: Chatter) -> None:
    await client.say("/start")
    await client.press("🛍 Каталог товаров")
    await client.press("Товар 3")
    assert "Цена: $3" in client.text()
    assert "В наличии: 3 шт." in client.text()
    assert client.buttons() == ["🛒 Купить", "Назад"]
    await client.press("Назад")
    assert "1 / 2" in client.buttons()


async def test_buy_from_stock_delivers_instantly(client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    await _set_balance(sessionmaker, USER_ID, 1000)
    await client.press("🛍 Каталог товаров")
    await client.press("Товар 3")
    await client.press("🛒 Купить")
    assert "К оплате: $3" in client.text()
    await client.press("✅ Оплатить с баланса")
    assert "DEMO-3-1" in client.text()
    assert await _balance(sessionmaker, USER_ID) == 700
    assert any("Новая покупка" in t for t in _sent_to(client, ADMIN_ID))
    await client.press("📜 История заказов")
    await client.press("№1")
    assert "DEMO-3-1" in client.text()


async def test_manual_product_goes_to_manager(
    client: Chatter, admin: Chatter, sessionmaker
) -> None:
    await client.say("/start")
    await _set_balance(sessionmaker, USER_ID, 500)
    await client.press("🛍 Каталог товаров")
    await client.press("Товар 2")
    await client.press("🛒 Купить")
    await client.press("✅ Оплатить с баланса")
    assert "Менеджер выдаст товар" in client.text()
    assert any("выдайте товар" in t for t in _sent_to(client, ADMIN_ID))
    await admin.say("/admin")
    await admin.press("🧾 Заказы")
    await admin.press("🕓 №1")
    await admin.press("✅ Выполнен")
    assert any("выполнен" in t for t in _sent_to(client, USER_ID))


async def test_not_enough_balance_is_explained(client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    await client.press("🛍 Каталог товаров")
    await client.press("Товар 1 ")
    await client.press("🛒 Купить")
    assert "Не хватает $1" in client.text()
    await client.press("✅ Оплатить с баланса")
    assert any("Недостаточно средств" in a for a in client.alerts())
    async with sessionmaker() as session:
        assert await Uow(session).orders.for_user(USER_ID) == []


async def test_double_press_buys_once(client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    await _set_balance(sessionmaker, USER_ID, 1000)
    await client.press("🛍 Каталог товаров")
    await client.press("Товар 1 ")
    await client.press("🛒 Купить")
    pay = client.callback_for("✅ Оплатить с баланса")
    await client.press("✅ Оплатить с баланса")
    await client.press_data(pay)
    assert await _balance(sessionmaker, USER_ID) == 900


async def test_profile_shows_user_data(client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    await _set_balance(sessionmaker, USER_ID, 1500)
    await client.press("👤 Профиль")
    text = client.text()
    assert "Имя: Тест" in text and f"ID: {USER_ID}" in text and "Тег: @tester" in text
    assert "Баланс: $15" in text and "Покупок: 0" in text
    assert {
        "📜 История заказов",
        "🎟 Активация промокода",
        "💳 Пополнить баланс",
        "👥 Реферальная система",
        "Назад",
    } <= set(client.buttons())


async def test_help_links_to_manager(client: Chatter) -> None:
    await client.say("/start")
    await client.press("❓ Помощь")
    button = client.markup().inline_keyboard[0][0]
    assert button.text == "💬 Связаться с менеджером" and button.url
    assert "Назад" in client.buttons()


async def test_client_does_not_see_edit_row(client: Chatter, admin: Chatter) -> None:
    await client.say("/start")
    assert "🔘 Кнопки" not in client.buttons()
    await admin.say("/start")
    assert "🔘 Кнопки" in admin.buttons()


async def test_word_start_opens_main_menu(client: Chatter) -> None:
    await client.say("Начать")
    assert "🛍 Каталог товаров" in client.buttons()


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


async def test_unknown_message_gets_hint(client: Chatter, admin: Chatter) -> None:
    await client.say("привет")
    assert any("нажмите /start" in t for t in _sent_to(client, USER_ID))
    await admin.say("🔥")
    assert any("Админка" in t for t in _sent_to(admin, ADMIN_ID))


def _documents(chatter: Chatter) -> list[str]:
    calls = chatter.session.calls
    return [c.document.data.decode() for c in calls if type(c).__name__ == "SendDocument"]


async def _stock_one(maker: async_sessionmaker, line: str) -> None:
    async with maker() as session:
        uow = Uow(session)
        product = next(p for p in await uow.catalog.products() if p.name == "Товар 3")
        await uow.catalog.clear_stock(product.id)
        await uow.catalog.add_stock(product.id, [line])
        await uow.commit()


async def test_long_stock_item_reaches_the_buyer_in_full(client: Chatter, sessionmaker) -> None:
    item = "KEY-" + "x" * 4996 + "-END"  # a cookie or session string from a .txt
    await client.say("/start")
    await _set_balance(sessionmaker, USER_ID, 1000)
    await _stock_one(sessionmaker, item)
    await client.press("🛍 Каталог товаров")
    await client.press("Товар 3")
    await client.press("🛒 Купить")
    await client.press("✅ Оплатить с баланса")
    assert "отдельным файлом" in client.text()
    assert _documents(client) == [item]
    await client.press("📜 История заказов")
    await client.press("№1")
    assert "отдельным файлом" in client.text()
    assert _documents(client) == [item, item]
    notice = next(t for t in _sent_to(client, ADMIN_ID) if "Новая покупка" in t)
    assert "KEY-xxx" in notice and "обрезано: всего 5004 символов" in notice


async def _orders(maker: async_sessionmaker, count: int, status: str) -> None:
    async with maker() as session:
        for n in range(count):
            content = f"CODE-{n + 1}" if status == "delivered" else ""
            session.add(
                Order(
                    user_id=USER_ID,
                    product_name=f"Item {n + 1}",
                    price_cents=100,
                    total_cents=100,
                    status=status,
                    content=content,
                )
            )
        await session.commit()


async def test_order_history_pages_reach_old_orders(client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    await _orders(sessionmaker, 11, "delivered")
    await client.press("👤 Профиль")
    await client.press("📜 История заказов")
    assert client.buttons()[0].startswith("№11 ·") and "1 / 2" in client.buttons()
    await client.press("▶️")
    assert any(b.startswith("№1 ·") for b in client.buttons()), client.buttons()
    await client.press("№1 ·")
    assert "CODE-1" in client.text()


async def test_profile_labels_keep_premium_emoji(admin: Chatter, client: Chatter) -> None:
    emoji = MessageEntity(
        type="custom_emoji", offset=0, length=2, custom_emoji_id="5368324170671202286"
    )
    await admin.say("/start")
    await admin.press("👤 Профиль")
    await admin.press("🏷 «ID:»")
    await admin.say("🆔 Номер:", entities=[emoji])
    assert f"🆔 Номер: {ADMIN_ID}" in admin.text()
    await client.say("/start")
    await client.press("👤 Профиль")
    text = client.text()
    assert f"\n🆔 Номер: {USER_ID}\n" in text and "Имя: Тест" in text
    last = [c for c in client.session.calls if getattr(c, "entities", None)][-1]
    label = next(e for e in last.entities if e.custom_emoji_id == "5368324170671202286")
    assert label.offset == len(text[: text.index("🆔")].encode("utf-16-le")) // 2


async def test_profile_label_cancel_returns_to_profile(admin: Chatter) -> None:
    await admin.say("/start")
    await admin.press("👤 Профиль")
    await admin.press("🏷 «Тег:»")
    await admin.press("Отмена")
    assert "Тег: @tester" in admin.text()
    await admin.say("просто текст")
    assert "просто текст @tester" not in admin.text()
