"""A file product (a script): opened by a screen button, paid from the balance, delivered as
the same document to every buyer, again from the order history, and replaced by the admin."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.catalog import Product
from shop_bot.db.models.content import Button
from shop_bot.keyboards.callbacks import ProductCb
from shop_bot.repos.uow import Uow
from tests.handlers.harness import USER_ID, Chatter


async def _setup(maker: async_sessionmaker, balance: int) -> int:
    """The product, a button for it on the help screen and the buyer's balance."""
    async with maker() as session:
        uow = Uow(session)
        product = await uow.generic.add(
            Product(
                name="Парсинг лидов",
                description="Читает чаты и присылает заказы.",
                price_cents=1000,
                delivery="file",
                file_id="FILE-v1",
                file_name="LeadMonitor-1.0.0.zip",
            )
        )
        help_screen = await uow.screens.get("help")
        assert help_screen is not None
        button = Button(screen_id=help_screen.id, row=9, text="💬 Парсинг лидов")
        button.action = f"item:{product.id}"
        await uow.generic.add(button)
        if balance:
            user = await uow.users.get(USER_ID)
            assert user is not None
            user.balance_cents = balance
        await uow.commit()
        return product.id


def _documents(chatter: Chatter) -> list[str]:
    calls = [c for c in chatter.session.calls if type(c).__name__ == "SendDocument"]
    return [str(c.document) for c in calls if c.chat_id == chatter.user_id]


async def _open_card(client: Chatter) -> None:
    await client.say("/start")
    await client.press("❓ Помощь")
    await client.press("💬 Парсинг лидов")


async def test_card_opens_from_button_and_goes_back(client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    await _setup(sessionmaker, 0)
    await _open_card(client)
    assert "Цена: $10" in client.text()
    assert "Читает чаты" in client.text()
    assert "В наличии" not in client.text()
    assert client.buttons() == ["🛒 Купить", "⬅️ Назад"]
    await client.press("⬅️ Назад")
    assert "💬 Парсинг лидов" in client.buttons()


async def test_file_product_is_not_in_catalog(client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    await _setup(sessionmaker, 0)
    await client.press("🛍 Каталог товаров")
    assert not any("Парсинг" in b for b in client.buttons())


async def test_buy_sends_the_file_and_history_sends_it_again(client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    await _setup(sessionmaker, 1500)
    await _open_card(client)
    await client.press("🛒 Купить")
    assert "К оплате: $10" in client.text()
    await client.press("✅ Оплатить с баланса")
    assert "📦 LeadMonitor-1.0.0.zip" in client.text()
    assert "Файл — в сообщении ниже" in client.text()
    assert _documents(client) == ["FILE-v1"]
    await client.press("📜 История заказов")
    await client.press("№1")
    assert _documents(client) == ["FILE-v1", "FILE-v1"]
    async with sessionmaker() as session:
        user = await Uow(session).users.get(USER_ID)
        assert user is not None and user.balance_cents == 500


async def test_without_a_file_it_cannot_be_bought(client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    product_id = await _setup(sessionmaker, 1500)
    async with sessionmaker() as session:
        uow = Uow(session)
        product = await uow.catalog.product(product_id)
        assert product is not None
        product.file_id = None
        await uow.commit()
    await _open_card(client)
    await client.press("🛒 Купить")
    assert any("закончился" in a for a in client.alerts())
    assert _documents(client) == []


async def test_admin_replaces_the_file(admin: Chatter, sessionmaker) -> None:
    await admin.say("/start")
    product_id = await _setup(sessionmaker, 0)
    await admin.say("/admin")
    await admin.press("📦 Товары")
    await admin.press("Парсинг лидов")
    assert "файлом «LeadMonitor-1.0.0.zip»" in admin.text()
    await admin.press("📎 Заменить файл")
    await admin.send_document("LeadMonitor-1.1.0.zip")
    async with sessionmaker() as session:
        product = await Uow(session).catalog.product(product_id)
        assert product is not None
        assert (product.file_id, product.file_name) == ("LeadMonitor-1.1.0.zip",) * 2
        assert product.delivery == "file"


async def test_long_description_needs_no_photo_limit(admin: Chatter, sessionmaker) -> None:
    """Without a photo the card is a plain message: up to 4096 characters, not 1024."""
    await admin.say("/start")
    product_id = await _setup(sessionmaker, 0)
    await admin.say("/admin")
    await admin.press("📦 Товары")
    await admin.press("Парсинг лидов")
    await admin.press("📝 Описание")
    await admin.say("а" * 1500)
    async with sessionmaker() as session:
        product = await Uow(session).catalog.product(product_id)
        assert product is not None and len(product.description) == 1500
        product.photo_file_id = "photo-1"
        await session.commit()
    await admin.press("📝 Описание")
    await admin.say("б" * 1500)
    assert any("сократите" in t.lower() for t in _sent_texts(admin))


def _sent_texts(chatter: Chatter) -> list[str]:
    names = {"SendMessage", "EditMessageText", "AnswerCallbackQuery"}
    return [
        str(getattr(c, "text", "") or "")
        for c in chatter.session.calls
        if type(c).__name__ in names
    ]


def _videos(chatter: Chatter) -> list[tuple[str, bool]]:
    calls = [c for c in chatter.session.calls if type(c).__name__ == "SendVideo"]
    return [
        (str(c.video), bool(c.supports_streaming)) for c in calls if c.chat_id == chatter.user_id
    ]


async def _set_video(maker: async_sessionmaker, product_id: int, video: str | None) -> None:
    async with maker() as session:
        uow = Uow(session)
        product = await uow.catalog.product(product_id)
        assert product is not None
        product.video_file_id = video
        await uow.commit()


async def test_video_button_sits_above_buy_and_sends_the_video(
    client: Chatter, sessionmaker
) -> None:
    await client.say("/start")
    product_id = await _setup(sessionmaker, 0)
    await _set_video(sessionmaker, product_id, "VIDEO-1")
    await _open_card(client)
    assert client.buttons() == ["🎬 Смотреть видео", "🛒 Купить", "⬅️ Назад"]
    card = client.text()
    await client.press("🎬 Смотреть видео")
    assert _videos(client) == [("VIDEO-1", True)]
    assert client.text() == card  # the card stays as it was, the video comes as a new message
    await client.press("🛒 Купить")
    assert "К оплате: $10" in client.text()


async def test_no_video_button_without_a_video(client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    product_id = await _setup(sessionmaker, 0)
    await _set_video(sessionmaker, product_id, "VIDEO-1")
    async with sessionmaker() as session:
        uow = Uow(session)
        other = await uow.generic.add(Product(name="Другой", price_cents=500))
        await uow.commit()
    await client.press_data(ProductCb(product_id=other.id).pack())
    assert "🎬 Смотреть видео" not in client.buttons()


async def test_old_video_button_after_the_video_is_removed(client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    product_id = await _setup(sessionmaker, 0)
    await _set_video(sessionmaker, product_id, "VIDEO-1")
    await _open_card(client)
    data = client.callback_for("🎬 Смотреть видео")
    await _set_video(sessionmaker, product_id, None)
    await client.press_data(data)
    assert _videos(client) == []
    assert "Видео пока нет." in client.alerts()
    await _open_card(client)
    assert client.buttons() == ["🛒 Купить", "⬅️ Назад"]


def _video_ids(chatter: Chatter) -> list[int]:
    calls = [c for c in chatter.session.calls if type(c).__name__ == "SendVideo"]
    return [chatter.session.sent_ids[id(c)] for c in calls]


def _deleted(chatter: Chatter) -> set[int]:
    calls = chatter.session.calls
    return {c.message_id for c in calls if type(c).__name__ == "DeleteMessage"}


async def test_back_removes_the_video_and_it_comes_again(client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    product_id = await _setup(sessionmaker, 0)
    await _set_video(sessionmaker, product_id, "VIDEO-1")
    await _open_card(client)
    await client.press("🎬 Смотреть видео")
    [first] = _video_ids(client)
    assert first not in _deleted(client)
    await client.press("⬅️ Назад")
    assert first in _deleted(client)
    await client.press("💬 Парсинг лидов")
    await client.press("🎬 Смотреть видео")
    second = _video_ids(client)[-1]
    assert second != first and second not in _deleted(client)


async def test_second_press_replaces_the_video(client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    product_id = await _setup(sessionmaker, 0)
    await _set_video(sessionmaker, product_id, "VIDEO-1")
    await _open_card(client)
    await client.press("🎬 Смотреть видео")
    await client.press("🎬 Смотреть видео")
    first, second = _video_ids(client)
    assert first in _deleted(client) and second not in _deleted(client)


async def test_buy_removes_the_video(client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    product_id = await _setup(sessionmaker, 0)
    await _set_video(sessionmaker, product_id, "VIDEO-1")
    await _open_card(client)
    await client.press("🎬 Смотреть видео")
    await client.press("🛒 Купить")
    assert _video_ids(client)[0] in _deleted(client)
