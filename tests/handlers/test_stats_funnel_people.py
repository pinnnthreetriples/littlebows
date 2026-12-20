"""«📈 Воронка → 🧾 3»: the people of the cohort behind a step, who did it and who did not, each
with the signs of the steps he did; the same people the funnel counted."""

from datetime import timedelta

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.handlers.admin.admin_lists import stamp
from shop_bot.handlers.admin.common import adm
from shop_bot.handlers.admin.stats_funnel import people_cb
from tests.handlers.harness import Chatter
from tests.handlers.stats_data import add_user, assert_short, line_count, ticked
from tests.handlers.test_stats_funnel import day, open_funnel, rows, seed

BILL_TEXT = """🧾 Открыли счёт 📅 Вчера
✅ Сделали 3 человека

1. 👤 @refund 🕐 {at} 🧾
2. 👤 @buyer 🕐 {at} 🎟 🧾 💵
3. 👤 @bonus 🕐 {at} 🎁 🧾"""


def joined(config: Settings) -> str:
    """Yesterday 10:00 shop time, as the lines write it."""
    return stamp(day(config, 1), config.tz)


async def test_the_people_who_opened_an_invoice_and_who_did_not_pay(
    admin: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await seed(sessionmaker, config)
    await open_funnel(admin, "Вчера")
    await admin.press("🧾 3")
    assert admin.text() == BILL_TEXT.format(at=joined(config))
    assert rows(admin) == [
        ["✅ Сделали 3", "❌ Не сделали 3"],
        ["💸 Не оплатили 2"],
        ["Сегодня", "✅ Вчера"],
        ["7 дней", "30 дней", "Всего"],
        ["⬅️ Назад", "🏠 Админка"],
    ]
    assert_short(admin)
    await admin.press("💸 Не оплатили")
    assert "💸 Не оплатили 2 человека" in admin.text()
    assert "@refund" in admin.text() and "@bonus" in admin.text() and "@buyer" not in admin.text()
    assert ticked(admin, "Не оплатили") and "Сделали 3" in admin.buttons()
    assert_short(admin)
    await admin.press("❌ Не сделали")
    text = admin.text()
    assert "❌ Не сделали 3 человека" in text and line_count(admin) == 3
    assert (
        f"👤 @free 🕐 {joined(config)} 🎮 🚫" in text
    )  # blocked, and the other platform's account is not here
    assert "@promo" in text and "@idle" in text and "@dc" not in text
    assert_short(admin)
    await admin.press("7 дней")  # the step and the filter stay
    assert admin.text().startswith("🧾 Открыли счёт 📅 7 дней\n❌ Не сделали 5 человек")
    assert ticked(admin, "Не сделали") and ticked(admin, "7 дней")
    await admin.press("⬅️ Назад")
    assert admin.text().startswith("📈 Воронка Telegram 📅 7 дней")


async def test_a_return_day_lists_only_the_people_it_can_measure(
    admin: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await seed(sessionmaker, config)
    await open_funnel(admin, "7 дней")
    await admin.press("🔁 1")
    assert "✅ Сделали 1 человек" in admin.text() and "@early" in admin.text()
    assert rows(admin)[0] == ["✅ Сделали 1", "❌ Не сделали 1"]  # 1 + 1 = the 2 measurable of 8
    await admin.press("❌ Не сделали")
    assert "@quiet" in admin.text() and line_count(admin) == 1
    assert_short(admin)


async def test_a_long_list_has_pages_and_a_stale_value_falls_back(
    admin: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    async with sessionmaker() as s:
        for n in range(1, 11):  # ten idle people, a minute apart: the latest first
            add_user(s, n, None, f"Гость {n}", created_at=day(config, 1) + timedelta(minutes=n))
        await s.commit()
    await open_funnel(admin, "Вчера")
    await admin.press("🎮 0")
    assert "✅ Сделали 0 человек" in admin.text() and "👤 Пока никого" in admin.text()
    await admin.press("❌ Не сделали")
    assert "1. 👤 Гость 10 " in admin.text() and line_count(admin) == 8
    assert "1 / 2" in admin.buttons()
    assert_short(admin)
    await admin.press("▶️")
    assert "9. 👤 Гость 2 " in admin.text() and "10. 👤 Гость 1 " in admin.text()
    await admin.press_data(people_cb("??", "nope", "zz", 99))
    assert admin.text().startswith("🎮 Бесплатная попытка 📅 Сегодня\n✅ Сделали 0 человек")
    await admin.press_data(adm("st_fwho"))
    assert ticked(admin, "Сделали") and ticked(admin, "Сегодня")
    await admin.press("⬅️ Назад")
    assert rows(admin)[1] == ["🎮 0", "🎁 0", "🎟 0"] and "📈 Воронка" in admin.text()


async def test_the_people_behind_a_visit_row_open_with_the_usual_filters(
    admin: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await seed(sessionmaker, config)
    await open_funnel(admin, "Вчера")
    await admin.press("🎬 3")
    assert admin.text().startswith("🎬 Купить видео 📅 Вчера\n✅ Сделали 3 человека")
    assert rows(admin)[0] == ["✅ Сделали 3", "❌ Не сделали 3"]
    assert line_count(admin) == 3 and "@free" in admin.text() and "@idle" not in admin.text()
    await admin.press("❌ Не сделали")
    assert "❌ Не сделали 3 человека" in admin.text() and "@idle" in admin.text()
    assert_short(admin)
    await admin.press("⬅️ Назад")
    await admin.press("💤 2")
    assert admin.text().startswith("💤 Никуда 📅 Вчера\n✅ Сделали 2 человека")
    assert "@idle" in admin.text() and "@promo" in admin.text() and line_count(admin) == 2
    assert_short(admin)


async def test_the_games_and_full_access_lists_open_too(
    admin: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await seed(sessionmaker, config)
    await open_funnel(admin, "Вчера")
    await admin.press("🍀 2")
    assert admin.text().startswith("🍀 Зона удачи 📅 Вчера\n✅ Сделали 2 человека")
    assert "@bonus" in admin.text() and "@buyer" in admin.text() and line_count(admin) == 2
    await admin.press("⬅️ Назад")
    await admin.press("💎 1")
    assert admin.text().startswith("💎 Полный доступ 📅 Вчера\n✅ Сделали 1 человек")
    assert "@buyer" in admin.text() and line_count(admin) == 1
    assert_short(admin)
