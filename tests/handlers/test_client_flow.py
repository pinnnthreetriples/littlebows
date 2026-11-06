from aiogram.types import MessageEntity
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import Order
from shop_bot.repos.uow import Uow
from shop_bot.services.commands import setup_commands
from tests.handlers.harness import ADMIN_ID, USER_ID, Chatter
from tests.handlers.video_helpers import LINK, buy_video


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
        "🎰 Испытать удачу",
        "👤 Профиль",
        "❓ Помощь",
        "🎬 Купить видео",
    ]


async def test_bought_videos_stay_in_the_order_history(client: Chatter, sessionmaker) -> None:
    await client.say("/start")
    await buy_video(sessionmaker, USER_ID)
    await client.press("👤 Профиль")
    await client.press("📜 История заказов")
    await client.press("№1")
    assert LINK in client.text()
    assert "Товар: 🎬 Видео ×1" in client.text()


async def test_a_waiting_order_goes_through_the_manager(
    client: Chatter, admin: Chatter, sessionmaker
) -> None:
    await client.say("/start")
    await _orders(sessionmaker, 1, "pending")
    await admin.say("/admin")
    await admin.press("🧾 Заказы")
    await admin.press("🕓 №1")
    await admin.press("✅ Выполнен")
    assert any("выполнен" in t for t in _sent_to(client, USER_ID))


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
    assert "🎰 Испытать удачу" in client.buttons()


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


async def test_many_videos_that_do_not_fit_a_message_are_sent_as_a_file(
    client: Chatter, sessionmaker
) -> None:
    links = [
        f"https://mega.nz/file/{n:03d}{'x' * 60}" for n in range(100)
    ]  # about 7 000 characters
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.videos.add_links(links)
        await uow.settings.set("video_max", "100")
        await uow.users.touch(USER_ID, "tester", "Тест", None)
        await uow.users.add_balance(USER_ID, 20_000, kind="other", note="test funds")
        await uow.commit()
    await client.say("/start")
    await client.press("🎬 Купить видео")
    await client.press("✍️ Своё количество")
    await client.say("100")
    await client.press("💰 Оплатить с баланса")
    assert "отдельным файлом" in client.text()
    documents = [
        c.document.data.decode() for c in client.session.calls if type(c).__name__ == "SendDocument"
    ]
    assert documents == ["\n".join(links)]
