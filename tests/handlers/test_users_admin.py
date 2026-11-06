from shop_bot.repos.uow import Uow
from tests.handlers.harness import USER_ID, Chatter
from tests.handlers.video_helpers import buy_video


async def test_users_list_shows_everyone_and_counts_buyers(
    admin: Chatter, client: Chatter, sessionmaker
) -> None:
    await client.say("/start")
    async with sessionmaker() as session:
        uow = Uow(session)
        for n in range(12):
            await uow.users.touch(5000 + n, None, f"Гость {n}", None)
        await uow.commit()
    await buy_video(sessionmaker, USER_ID)
    await admin.say("/admin")
    assert "👥 Пользователей: 13, из них купили: 1" in admin.text()
    await admin.press("👥 Пользователи")
    assert admin.text().startswith("👥 Пользователи: 13") and "купили: 1" in admin.text()
    assert "1 / 2" in admin.buttons()
    await admin.press("▶️")
    assert "Тест · @tester · 🛒 1" in admin.buttons()
    await admin.press("Тест · @tester · 🛒 1")
    assert admin.text().startswith("Пользователь Тест") and "Покупок: 1" in admin.text()
    await admin.press("⬅️ К списку пользователей")
    assert admin.text().startswith("👥 Пользователи: 13")


async def test_the_user_card_has_no_balance(admin: Chatter, client: Chatter) -> None:
    await client.say("/start")
    await admin.say("/admin")
    await admin.press("👥 Пользователи")
    await admin.press("🔎 Найти по ID или @тегу")
    await admin.say("@tester")
    assert admin.text().startswith("Пользователь Тест") and "Покупок: 0" in admin.text()
    assert "алан" not in admin.text() and "💰 Изменить баланс" not in admin.buttons()
