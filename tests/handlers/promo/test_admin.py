"""«🏷 Промокоды» in the admin: the lists, the creation wizard, the code's card and its buttons."""

from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import PromoCode, PromoUse, User
from shop_bot.services.lifetime import utc_now
from tests.handlers.harness import Chatter
from tests.handlers.promo.helpers import make_code, notes, stored


async def _open(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("🏷 Промокоды")


async def _all(maker: async_sessionmaker) -> list[PromoCode]:
    async with maker() as session:
        return list((await session.scalars(select(PromoCode))).all())


async def test_the_menu_leads_to_the_lists_with_their_counts(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await make_code(sessionmaker, "ONE")
    await make_code(sessionmaker, "TWO", active=False)
    await make_code(sessionmaker, "OLD", expires_at=utc_now() - timedelta(hours=1))
    await make_code(sessionmaker, "ALL", max_uses=1, uses=1)
    await make_code(sessionmaker, "MINE", owner_id=5)  # a personal code from a notification
    await _open(admin)
    assert admin.buttons() == [
        "➕ Создать",
        "🟢 Активные (1)",
        "⚪️ Выключенные / истёкшие (3)",
        "🏠 Админка",
    ]
    await admin.press("🟢 Активные")
    assert admin.buttons() == ["ONE · 25% · 0/∞", "⬅️ Назад", "🏠 Админка"]
    await admin.press("⬅️ Назад")
    await admin.press("⚪️ Выключенные")
    labels = admin.buttons()
    assert len(labels) == 5 and "⏸ TWO · 25% · 0/∞" in labels
    assert "⌛ OLD · 25% · 0/∞" in labels and "🚫 ALL · 25% · 1/1" in labels
    await admin.press("⬅️ Назад")
    await admin.press("🏠 Админка")
    assert "📣 Рассылка" in admin.buttons()  # back in the admin menu


async def test_a_long_list_is_paged(admin: Chatter, sessionmaker: async_sessionmaker) -> None:
    for n in range(10):
        await make_code(sessionmaker, f"CODE{n:02d}")
    await _open(admin)
    await admin.press("🟢 Активные")
    assert "1 / 2" in admin.buttons() and sum("CODE" in b for b in admin.buttons()) == 8
    await admin.press("▶️")
    assert sum("CODE" in b for b in admin.buttons()) == 2 and "2 / 2" in admin.buttons()


async def test_the_wizard_asks_one_question_per_step_and_creates_the_code(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open(admin)
    await admin.press("➕ Создать")
    assert "Шаг 1 из 6" in admin.text() and "🎲 Сгенерировать" in admin.buttons()
    await admin.say("spring-25")
    assert "Шаг 2 из 6" in admin.text()
    assert admin.buttons()[:5] == ["10%", "25%", "50%", "100%", "✏️ Своя"]
    await admin.press("25%")
    assert "Шаг 3 из 6" in admin.text() and "✅ 💎 Полный доступ" in admin.buttons()
    await admin.press("✅ 💎 Полный доступ")
    assert "▫️ 💎 Полный доступ" in admin.buttons()
    await admin.press("➡️ Дальше")
    assert "Шаг 4 из 6" in admin.text()
    assert admin.buttons()[:5] == ["1", "10", "100", "∞", "✏️ Своё"]
    await admin.press("10")
    assert "Шаг 5 из 6" in admin.text() and admin.buttons()[:2] == ["1 раз", "∞ без ограничений"]
    await admin.press("1 раз")
    assert "Шаг 6 из 6" in admin.text()
    assert admin.buttons()[:5] == ["Без срока", "1 день", "7 дней", "30 дней", "📅 Дата"]
    await admin.press("7 дней")
    summary = admin.text()
    assert summary.startswith("Новый промокод\nКод: SPRING-25")
    assert "Скидка: 25%" in summary
    assert "Действует на: 🎬 Купить видео, 🍀 Попытки в играх" in summary
    assert "Всего использований: 10" in summary and "На одного человека: 1 раз(а)" in summary
    assert "осталось 7 дн." in summary and "МСК" in summary
    assert await _all(sessionmaker) == []  # nothing is made before «Создать»
    await admin.press("✅ Создать")
    card = admin.text()
    assert card.startswith("🏷 Промокод SPRING-25\nСтатус: 🟢 активен")
    assert "Использовано: 0 из 10" in card
    (promo,) = await _all(sessionmaker)
    assert (promo.code, promo.percent, promo.max_uses, promo.per_user) == ("SPRING-25", 25, 10, 1)
    assert promo.scopes == ["video", "game_tries"] and promo.active and promo.uses == 0
    assert promo.expires_at is not None
    assert timedelta(days=6, hours=23) < promo.expires_at - utc_now() <= timedelta(days=7)


async def test_the_wizard_takes_a_generated_code_and_own_values(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open(admin)
    await admin.press("➕ Создать")
    await admin.press("🎲 Сгенерировать")
    assert "Шаг 2 из 6" in admin.text()
    await admin.press("✏️ Своя")
    await admin.say("150")
    assert "от 1 до 100" in notes(admin)[-1]
    await admin.say("33")
    assert "Шаг 3 из 6" in admin.text()
    await admin.press("➡️ Дальше")
    await admin.press("✏️ Своё")
    await admin.say("много")
    assert "целое число" in notes(admin)[-1]
    await admin.say("5")
    await admin.press("∞ без ограничений")
    await admin.press("📅 Дата")
    await admin.say("01.01.2020")
    assert "уже прошла" in notes(admin)[-1]
    await admin.say("31.12.2099")
    assert "Срок: до 31.12.2099 23:59 МСК" in admin.text()
    await admin.press("✅ Создать")
    (promo,) = await _all(sessionmaker)
    assert len(promo.code) == 8 and promo.percent == 33 and promo.max_uses == 5
    assert promo.per_user is None and promo.scopes == ["video", "full_access", "game_tries"]
    assert promo.expires_at == datetime(2099, 12, 31, 20, 59, 59)  # the end of the day, Moscow


async def test_the_wizard_refuses_a_bad_or_taken_code_and_an_empty_choice(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await make_code(sessionmaker, "TAKEN")
    await _open(admin)
    await admin.press("➕ Создать")
    await admin.say("ab")
    assert "от 3 до 32" in notes(admin)[-1]
    await admin.say("taken")
    assert "уже есть" in notes(admin)[-1]
    await admin.say("fresh")
    await admin.press("10%")
    for label in ("✅ 🎬 Купить видео", "✅ 💎 Полный доступ", "✅ 🍀 Попытки в играх"):
        await admin.press(label)
    await admin.press("➡️ Дальше")
    assert "Выберите хотя бы один раздел" in admin.alerts()[-1]
    assert "Шаг 3 из 6" in admin.text()


async def test_cancelling_the_wizard_makes_nothing(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open(admin)
    await admin.press("➕ Создать")
    await admin.say("never")
    await admin.press("Отмена")
    assert "🟢 Активные (0)" in admin.buttons()
    assert await _all(sessionmaker) == []


async def test_the_card_shows_the_terms_and_its_buttons(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    ends = utc_now() + timedelta(days=3)
    await make_code(sessionmaker, "CARD", uses=2, max_uses=5, per_user=1, expires_at=ends)
    await _open(admin)
    await admin.press("🟢 Активные")
    await admin.press("CARD")
    text = admin.text()
    assert text.startswith("🏷 Промокод CARD\nСтатус: 🟢 активен\nСкидка: 25%")
    assert "Действует на: 🎬 Купить видео" in text and "Использовано: 2 из 5" in text
    assert "На одного человека: 1 раз(а)" in text and "осталось 3 дн." in text
    assert admin.buttons() == [
        "✏️ Скидка",
        "✏️ На что",
        "✏️ Лимиты",
        "✏️ Срок",
        "⏸ Выключить",
        "📊 Кто использовал",
        "🗑 Удалить",
        "⬅️ Назад",
        "🏠 Админка",
    ]


async def test_the_terms_of_a_code_are_edited_from_its_card(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await make_code(sessionmaker, "EDIT")
    await _open(admin)
    await admin.press("🟢 Активные")
    await admin.press("EDIT")
    await admin.press("✏️ Скидка")
    await admin.press("50%")
    assert "Скидка: 50%" in admin.text()
    await admin.press("✏️ На что")
    await admin.press("▫️ 💎 Полный доступ")
    await admin.press("✅ Готово")
    assert "Действует на: 🎬 Купить видео, 💎 Полный доступ" in admin.text()
    await admin.press("✏️ Лимиты")
    await admin.press("100")  # the total, then the per-person question
    assert "Сколько раз его может использовать один человек" in admin.text()
    await admin.press("1 раз")
    assert "Использовано: 0 из 100" in admin.text() and "1 раз(а)" in admin.text()
    await admin.press("✏️ Срок")
    await admin.press("30 дней")
    assert "осталось 30 дн." in admin.text()
    await admin.press("✏️ Срок")
    await admin.press("Без срока")
    assert "Срок: без срока" in admin.text()
    promo = await stored(sessionmaker, "EDIT")
    assert (promo.percent, promo.max_uses, promo.per_user, promo.expires_at) == (50, 100, 1, None)
    assert promo.scopes == ["video", "full_access"]


async def test_a_code_is_switched_off_and_on(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await make_code(sessionmaker, "TOGGLE")
    await _open(admin)
    await admin.press("🟢 Активные")
    await admin.press("TOGGLE")
    await admin.press("⏸ Выключить")
    assert "Статус: ⏸ выключен" in admin.text() and "▶️ Включить" in admin.buttons()
    assert not (await stored(sessionmaker, "TOGGLE")).active
    await admin.press("▶️ Включить")
    assert "Статус: 🟢 активен" in admin.text()


async def test_an_expired_code_says_so(admin: Chatter, sessionmaker: async_sessionmaker) -> None:
    await make_code(sessionmaker, "OLD", expires_at=utc_now() - timedelta(days=1))
    await _open(admin)
    await admin.press("⚪️ Выключенные")
    await admin.press("⌛ OLD")
    assert "Статус: ⌛ срок истёк" in admin.text() and "Срок: истёк" in admin.text()


async def test_who_used_a_code_is_listed_with_dates_and_paged(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    promo_id = await make_code(sessionmaker, "WHO", uses=17)
    async with sessionmaker() as session:
        for n in range(17):
            session.add(User(id=500 + n, first_name=f"Имя{n}", username=f"user{n}" if n else None))
            await session.flush()
            session.add(
                PromoUse(
                    promo_id=promo_id, user_id=500 + n, used_at=datetime(2026, 11, 1, 9, n % 60)
                )
            )
        await session.commit()
    await _open(admin)
    await admin.press("🟢 Активные")
    await admin.press("WHO")
    await admin.press("📊 Кто использовал")
    text = admin.text()
    assert text.startswith("📊 Кто использовал WHO 👥 17")
    assert "1. 👤 @user16 🕐 01.11 12:16" in text  # the latest first, Moscow time
    assert "15. 👤 @user2 " in text and "16." not in text
    assert " · " not in text and "(516)" not in text  # no separators, no ids
    await admin.press("▶️")
    assert "16. 👤 @user1 " in admin.text() and "17. 👤 Имя0 " in admin.text()
    await admin.press("⬅️ Назад")
    assert admin.text().startswith("🏷 Промокод WHO")


async def test_nobody_has_used_a_new_code(admin: Chatter, sessionmaker: async_sessionmaker) -> None:
    await make_code(sessionmaker, "NEW")
    await _open(admin)
    await admin.press("🟢 Активные")
    await admin.press("NEW")
    await admin.press("📊 Кто использовал")
    assert "👤 Пока никого." in admin.text()


async def test_a_code_is_deleted_after_a_confirmation(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await make_code(sessionmaker, "GONE")
    await _open(admin)
    await admin.press("🟢 Активные")
    await admin.press("GONE")
    await admin.press("🗑 Удалить")
    assert "Удалить промокод GONE?" in admin.text()
    await admin.press("Нет")
    assert admin.text().startswith("🏷 Промокод GONE")
    await admin.press("🗑 Удалить")
    await admin.press("Да, удалить")
    assert "🟢 Активные (0)" in admin.buttons()
    assert await _all(sessionmaker) == []


async def test_a_personal_code_of_a_notification_is_not_an_admin_card(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    mine = await make_code(sessionmaker, "MINE", owner_id=5)
    await admin.say("/admin")
    await admin.press_data(f"a:promo:item:{mine}:1:")
    assert "Промокод не найден" in admin.alerts()[-1]
