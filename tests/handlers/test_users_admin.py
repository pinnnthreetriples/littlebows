from shop_bot.repos.uow import Uow
from tests.handlers.harness import USER_ID, Chatter


async def test_users_list_shows_everyone_and_counts_buyers(
    admin: Chatter, client: Chatter, sessionmaker
) -> None:
    await client.say("/start")
    async with sessionmaker() as session:
        uow = Uow(session)
        for n in range(12):
            await uow.users.touch(5000 + n, None, f"Гость {n}", None)
        user = await uow.users.get(USER_ID)
        assert user is not None
        user.balance_cents = 200
        await uow.commit()
    await client.press("🛍 Каталог товаров")
    await client.press("Товар 2")
    await client.press("🛒 Купить")
    await client.press("✅ Оплатить с баланса")
    await admin.say("/admin")
    assert "👥 Пользователей: 13, из них купили: 1" in admin.text()
    await admin.press("👥 Пользователи")
    assert admin.text().startswith("👥 Пользователи: 13") and "купили: 1" in admin.text()
    assert "1 / 2" in admin.buttons()
    await admin.press("▶️")
    assert "Тест · @tester · 🛒 1 · $0" in admin.buttons()
    await admin.press("Тест · @tester · 🛒 1 · $0")
    assert admin.text().startswith("Пользователь Тест") and "Покупок: 1" in admin.text()
    await admin.press("⬅️ К списку пользователей")
    assert admin.text().startswith("👥 Пользователи: 13")
