import io

from aiogram.types import MessageEntity
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from tests.handlers.harness import USER_ID, Chatter

EMOJI_ID = "5368324170671202286"


async def _open_card(chatter: Chatter, name: str) -> None:
    await chatter.say("/start")
    await chatter.press("🛍 Каталог товаров")
    await chatter.press(name)


async def test_card_edits_change_only_that_product(
    admin: Chatter, client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open_card(admin, "Товар 1 ")
    await admin.press("📝 Описание")
    await admin.say("Ключ Steam на 1 игру")
    await admin.press("🖼 Фото")
    await admin.send_photo("photo-steam")
    await admin.press("💰 Цена")
    await admin.say("14.90")
    async with sessionmaker() as session:
        uow = Uow(session)
        first, second = await uow.catalog.product(1), await uow.catalog.product(2)
        screen = await uow.screens.get("product")
    assert first is not None and second is not None and screen is not None
    assert (first.description, first.photo_file_id, first.price_cents) == (
        "Ключ Steam на 1 игру",
        "photo-steam",
        1490,
    )
    assert second.photo_file_id is None and screen.photo_file_id is None
    await _open_card(client, "Товар 1 ")
    assert "Ключ Steam на 1 игру" in client.text() and "$14.90 (≈ 1 490 ₽)" in client.text()


async def test_add_and_delete_product_from_catalog(
    admin: Chatter, client: Chatter, sessionmaker
) -> None:
    await admin.say("/start")
    await admin.press("🛍 Каталог товаров")
    await admin.press("➕ Добавить товар")
    assert "шаг 1 из 5" in admin.text()
    await admin.say("Новый товар")
    await admin.say("990")
    await admin.press("Пропустить")
    await admin.press("Без фото")
    await admin.say("CODE-1\nCODE-2")
    assert admin.text().startswith("✅ Товар добавлен")
    assert "осталось 2 шт." in admin.text()
    await _open_card(admin, "Товар 1 ")
    await admin.press("🗑 Удалить товар")
    await admin.press("🗑 Да, удалить")
    assert "➕ Добавить товар" in admin.buttons()
    async with sessionmaker() as session:
        names = [p.name for p in await Uow(session).catalog.products(only_active=False)]
    assert "Товар 1" not in names and "Новый товар" in names
    await client.say("/start")
    await client.press("🛍 Каталог товаров")
    assert not any(b.startswith("Товар 1 ") for b in client.buttons())


async def test_stock_lines_switch_to_auto_delivery(admin: Chatter, sessionmaker) -> None:
    await _open_card(admin, "Товар 2")
    await admin.press("📦 Склад")
    await admin.press("➕ Добавить единицы")
    await admin.say("KEY-1\nKEY-2\n\nKEY-3")
    assert admin.text().startswith("📦 Склад «Товар 2»: 3 шт.")
    async with sessionmaker() as session:
        uow = Uow(session)
        product = await uow.catalog.product(2)
        assert product is not None and product.delivery == "auto"
        assert await uow.catalog.stock_left(2) == 3
    await admin.press("🧹 Очистить склад")
    assert admin.text().startswith("📦 Склад «Товар 2»: 0 шт.")


async def test_sold_out_product_cannot_be_bought(client: Chatter, admin: Chatter) -> None:
    await _open_card(admin, "Товар 1 ")
    await admin.press("📦 Склад")
    await admin.press("🧹 Очистить склад")
    await client.say("/start")
    await client.press("🛍 Каталог товаров")
    assert "Товар 1 — $1 (≈ 100 ₽) · нет в наличии" in client.buttons()
    await client.press("Товар 1 ")
    await client.press("🛒 Купить")
    assert any("закончился" in a for a in client.alerts())


async def test_hidden_product_disappears_for_client(admin: Chatter, client: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("📦 Товары")
    await admin.press("Товар 4")
    await admin.press("🙈 Скрыть")
    await client.say("/start")
    await client.press("🛍 Каталог товаров")
    assert not any(b.startswith("Товар 4") for b in client.buttons())


async def test_admin_changes_client_balance(admin: Chatter, client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    await admin.say("/admin")
    await admin.press("👥 Пользователи")
    await admin.press("🔎 Найти по ID или @тегу")
    await admin.say("@tester")
    await admin.press("💰 Изменить баланс")
    await admin.say("7.5")
    await admin.press("Без комментария")
    assert "Баланс: $7.50 (≈ 750 ₽)" in admin.text()
    await admin.press("💰 Изменить баланс")
    await admin.say("-10")
    sent = [c.text or "" for c in admin.session.calls if type(c).__name__ == "SendMessage"]
    assert any("Нельзя списать больше" in t for t in sent)
    async with sessionmaker() as session:
        user = await Uow(session).users.get(USER_ID)
        assert user is not None and user.balance_cents == 750


async def test_refund_returns_money(admin: Chatter, client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    async with sessionmaker() as session:
        uow = Uow(session)
        user = await uow.users.get(USER_ID)
        assert user is not None
        user.balance_cents = 200
        await uow.commit()
    await client.press("🛍 Каталог товаров")
    await client.press("Товар 2")
    await client.press("🛒 Купить")
    await client.press("✅ Оплатить с баланса")
    await admin.say("/admin")
    await admin.press("🧾 Заказы")
    await admin.press("🕓 №1")
    await admin.press("↩️ Отменить и вернуть деньги")
    await admin.press("Да, вернуть деньги")
    assert "отменён, деньги возвращены" in admin.text()
    async with sessionmaker() as session:
        user = await Uow(session).users.get(USER_ID)
        assert user is not None and user.balance_cents == 200


async def test_rename_product_from_card_and_admin(
    admin: Chatter, client: Chatter, sessionmaker
) -> None:
    await _open_card(admin, "Товар 1 ")
    await admin.press("✏️ Название")
    await admin.say("Подписка Netflix")
    assert admin.text().startswith("Подписка Netflix")
    await admin.say("/admin")
    await admin.press("📦 Товары")
    await admin.press("Товар 2")
    await admin.press("✏️ Название")
    await admin.say("Ключ Steam")
    assert admin.text().startswith("Ключ Steam")
    await client.say("/start")
    await client.press("🛍 Каталог товаров")
    assert {"Подписка Netflix — $1 (≈ 100 ₽)", "Ключ Steam — $2 (≈ 200 ₽)"} <= set(client.buttons())


async def test_wizard_manual_product_and_cancel(
    admin: Chatter, client: Chatter, sessionmaker
) -> None:
    await admin.say("/admin")
    await admin.press("📦 Товары")
    await admin.press("➕ Добавить товар")
    await admin.press("✖️ Отменить")
    await admin.press("➕ Добавить товар")
    await admin.say("Аккаунт под заказ")
    await admin.say("abc")
    assert any(
        "в долларах" in (c.text or "")
        for c in admin.session.calls
        if type(c).__name__ == "SendMessage"
    )
    await admin.say("25")
    await admin.say("Сделаем за сутки")
    await admin.send_photo("photo-acc")
    await admin.press("👤 Выдаёт менеджер вручную")
    assert "Выдача: вручную менеджером" in admin.text()
    assert admin.last is not None and admin.last.photo
    async with sessionmaker() as session:
        names = [p.name for p in await Uow(session).catalog.products(only_active=False)]
    assert names.count("Аккаунт под заказ") == 1
    await client.say("/start")
    await client.press("🛍 Каталог товаров")
    await client.press("▶️")
    assert "Аккаунт под заказ — $25 (≈ 2 500 ₽)" in client.buttons()


async def test_stock_from_txt_file(admin: Chatter, sessionmaker, monkeypatch) -> None:
    async def fake_download(document, *args, **kwargs):
        return io.BytesIO(b"K1\nK2\nK3\n")

    monkeypatch.setattr(admin.bot, "download", fake_download)
    await admin.say("/admin")
    await admin.press("📦 Товары")
    await admin.press("Товар 2")
    await admin.press("📦 Склад")
    await admin.press("➕ Добавить единицы")
    await admin.send_document("keys.txt")
    assert admin.text().startswith("📦 Склад «Товар 2»: 3 шт.")
    assert "• K1" in admin.text()


async def test_premium_emoji_in_name_becomes_icon(admin: Chatter, client: Chatter) -> None:
    emoji = MessageEntity(type="custom_emoji", offset=0, length=4, custom_emoji_id=EMOJI_ID)
    await _open_card(admin, "Товар 2")
    await admin.press("✏️ Название")
    await admin.say("🇷🇺 Госуслуги", entities=[emoji])
    await client.say("/start")
    await client.press("🛍 Каталог товаров")
    button = next(
        b for row in client.markup().inline_keyboard for b in row if b.text.startswith("Госуслуги")
    )
    assert button.icon_custom_emoji_id == EMOJI_ID
    await client.press("Госуслуги")
    assert client.text().startswith("🇷🇺 Госуслуги")
    sent = [
        c
        for c in client.session.calls
        if getattr(c, "caption_entities", None) or getattr(c, "entities", None)
    ]
    last = sent[-1]
    entities = getattr(last, "entities", None) or getattr(last, "caption_entities", None)
    assert entities[0].custom_emoji_id == EMOJI_ID and entities[0].offset == 0


async def test_name_and_description_prompts_send_current_text(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("📦 Товары")
    await admin.press("Товар 2")
    await admin.press("📝 Описание")
    await admin.say("Старое описание")
    await admin.press("✏️ Название")
    sent = [c for c in admin.session.calls if type(c).__name__ == "SendMessage"]
    assert sent[-2].text == "Товар 2"
    assert "скопируйте" in admin.text()
    await admin.press("Отмена")
    await admin.press("📝 Описание")
    sent = [c for c in admin.session.calls if type(c).__name__ == "SendMessage"]
    assert sent[-2].text == "Старое описание"


async def test_price_label_with_premium_emoji_on_every_card(
    admin: Chatter, client: Chatter
) -> None:
    emoji = MessageEntity(type="custom_emoji", offset=0, length=2, custom_emoji_id=EMOJI_ID)
    await _open_card(admin, "Товар 2")
    await admin.press("🏷 Подпись цены (у всех товаров)")
    sent = [c for c in admin.session.calls if type(c).__name__ == "SendMessage"]
    assert sent[-2].text == "Цена:"
    await admin.say("💰 Стоимость:", entities=[emoji])
    await _open_card(client, "Товар 3")
    assert "\n💰 Стоимость: $" in client.text()
    last = [c for c in client.session.calls if getattr(c, "entities", None)][-1]
    label = next(e for e in last.entities if e.custom_emoji_id == EMOJI_ID)
    assert label.offset == len("Товар 3\n")


async def test_purchase_labels_keep_premium_emoji(admin: Chatter, client: Chatter) -> None:
    emoji = MessageEntity(type="custom_emoji", offset=0, length=2, custom_emoji_id=EMOJI_ID)
    await _open_card(admin, "Товар 3")
    await admin.press("🛒 Купить")
    await admin.press("🏷 «К оплате:»")
    await admin.say("💳 Итого:", entities=[emoji])
    assert "💳 Итого: $" in admin.text()
    await _open_card(client, "Товар 3")
    await client.press("🛒 Купить")
    text = client.text()
    assert "\nТовар: Товар 3\n" in text and "\n💳 Итого: $" in text
    last = [c for c in client.session.calls if getattr(c, "entities", None)][-1]
    label = next(e for e in last.entities if e.custom_emoji_id == EMOJI_ID)
    assert label.offset == len(text[: text.index("💳")].encode("utf-16-le")) // 2


async def test_shortfall_label_keeps_premium_emoji(admin: Chatter) -> None:
    emoji = MessageEntity(type="custom_emoji", offset=0, length=2, custom_emoji_id=EMOJI_ID)
    await _open_card(admin, "Товар 3")
    await admin.press("🛒 Купить")
    await admin.press("🏷 «Не хватает»")
    await admin.say("😢 Не хватает", entities=[emoji])
    assert "😢 Не хватает $" in admin.text() and "— пополните баланс." in admin.text()
