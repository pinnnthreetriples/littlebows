"""«📊 Статистика → 👥 Новые / 🏷 Промокоды / 🔥 Активные»: people lists with the counters' numbers."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import PromoCode, PromoUse, StarsPayment
from tests.handlers.harness import Chatter
from tests.handlers.stats_data import (
    add_invoice,
    add_play,
    add_user,
    ago,
    assert_short,
    count_on,
    line_count,
)


async def seed_people(maker: async_sessionmaker) -> None:
    async with maker() as s:
        add_user(s, 1, "new1", "Новый", created_at=ago(minutes=1), source="vk")
        add_user(s, 2, None, "Три дня", created_at=ago(days=3))
        add_user(s, 3, "old", created_at=ago(days=100), source="tg")
        add_user(s, 4, None, "", created_at=ago(days=100))
        add_user(s, 5, "refunded", created_at=ago(days=100))
        sale = PromoCode(code="SALE", percent=10, scopes=["video"])
        other = PromoCode(code="OTHER", percent=5, scopes=["video"])
        s.add_all([sale, other])
        await s.flush()
        s.add_all(
            [
                PromoUse(promo_id=sale.id, user_id=1, used_at=ago(minutes=2)),
                PromoUse(promo_id=other.id, user_id=2, used_at=ago(days=3)),
                PromoUse(promo_id=sale.id, user_id=3, used_at=ago(days=50)),
            ]
        )
        await add_play(s, 1, ago(minutes=3))
        await add_invoice(s, 1, ago(minutes=2), stars=80)
        await add_invoice(s, 2, ago(minutes=2), stars=80)
        await add_play(s, 3, ago(minutes=1))
        gone = await add_invoice(s, 5, ago(minutes=1), stars=80, stars_charge_id="ch-5")
        s.add(
            StarsPayment(
                charge_id="ch-5",
                payload=f"inv-{gone.id}",
                currency="XTR",
                total_amount=80,
                status="refunded",
                invoice_id=gone.id,
            )
        )
        await s.commit()


async def open_list(admin: Chatter, button: str, period: str = "Сегодня") -> int:
    """Opens a section; returns the number its button carried."""
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    if period != "Сегодня":
        await admin.press(period)
    shown = count_on(admin, button)
    await admin.press(button)
    return shown


async def test_new_users_are_listed_with_their_source_newest_first(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_people(sessionmaker)
    assert await open_list(admin, "👥 Новые") == 1 and "1 человек" in admin.text()
    assert "1. 👤 @new1 🕐 " in admin.text() and " 🔗 vk" in admin.text()
    assert await open_list(admin, "👥 Новые", "Всего") == 5 and line_count(admin) == 5
    text = admin.text()
    assert text.index("@new1") < text.index("Три дня") < text.index("@old")
    assert "👤 — 🕐 " in text and " 🔗 tg" in text  # a user with no name; the source
    assert text.count("🔗") == 2  # only where it is known
    assert "источник" not in text and "·" not in text and "(1)" not in text
    assert_short(admin)


async def test_promo_uses_name_the_person_and_the_code(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_people(sessionmaker)
    assert await open_list(admin, "🏷 Промокоды") == 1 and "1 использование" in admin.text()
    assert "1. 🏷 SALE 👤 @new1 🕐 " in admin.text() and "·" not in admin.text()
    assert await open_list(admin, "🏷 Промокоды", "Всего") == 3 and line_count(admin) == 3
    assert "🏷 SALE 👤" in admin.text() and "🏷 OTHER 👤" in admin.text()
    assert await open_list(admin, "🏷 Промокоды", "7 дней") == 2 and line_count(admin) == 2


async def test_active_people_are_told_by_what_they_did(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_people(sessionmaker)
    shown = await open_list(admin, "🔥 Активные")
    assert shown == 3 and "3 человека" in admin.text() and line_count(admin) == 3
    text = admin.text()
    assert "🎮 💵 👤 @new1 🕐 " in text  # played and paid
    assert "💵 👤 Три дня 🕐 " in text and "🎮 👤 @old 🕐 " in text
    assert "(5)" not in text and "refunded" not in text  # a refunded payment is not activity
    assert text.endswith("🎮 играл 💵 платил") and "·" not in text


async def test_the_period_is_two_rows_of_buttons_and_stays_through_the_list_and_back(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_people(sessionmaker)
    await open_list(admin, "👥 Новые", "7 дней")
    assert "👥 Новые 📅 7 дней" in admin.text()
    periods = ["Сегодня", "Вчера", "✅ 7 дней", "30 дней", "Всего"]
    assert admin.buttons() == [*periods, "📄 Текстом", "⬅️ Назад", "🏠 Админка"]  # one page
    await admin.press("30 дней")
    assert "👥 Новые 📅 30 дней" in admin.text() and "✅ 30 дней" in admin.buttons()
    await admin.press("⬅️ Назад")
    assert "✅ 30 дней" in admin.buttons() and "👥 Новые 2" in admin.buttons()


async def test_people_come_eight_to_a_page(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as s:
        for n in range(1, 11):
            add_user(s, n, f"u{n}", created_at=ago(minutes=n))
        await s.commit()
    assert await open_list(admin, "👥 Новые") == 10
    assert line_count(admin) == 8 and "1 / 2" in admin.buttons() and "@u9 " not in admin.text()
    # The pager is above the period rows.
    assert admin.buttons().index("1 / 2") < admin.buttons().index("✅ Сегодня")
    await admin.press("▶️")
    assert line_count(admin) == 2 and "9. 👤 @u9" in admin.text() and "10. 👤 @u10" in admin.text()
    await admin.press("◀️")
    assert line_count(admin) == 8 and "1. 👤 @u1 " in admin.text()


async def test_nobody_is_one_phrase_in_every_list(admin: Chatter) -> None:
    for button, head in (
        ("👥 Новые", "0 человек"),
        ("🏷 Промокоды", "0 использований"),
        ("🔥 Активные", "0 человек"),
    ):
        assert await open_list(admin, button) == 0
        assert head in admin.text() and "👤 Пока никого за этот период" in admin.text()
        assert "🎮 играл" not in admin.text()  # no legend under nothing
