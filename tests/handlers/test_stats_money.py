"""«📊 Статистика → 💰 Выручка»: the payments behind the revenue, refunds marked, not summed."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import StarsPayment
from tests.handlers.harness import Chatter
from tests.handlers.stats_data import (
    add_invoice,
    add_user,
    ago,
    assert_short,
    line_count,
    ticked,
)


async def seed_payments(maker: async_sessionmaker) -> None:
    """Today: Stars for a video, CryptoBot for full access, Stars for tries with a promo code,
    a free promo payment, a refunded Stars payment and one still pending (not a payment).
    Forty days ago: a CryptoBot video."""
    async with maker() as s:
        add_user(s, 1, "payer")
        add_user(s, 2, None, "Второй")
        await add_invoice(s, 1, ago(minutes=9), stars=80)
        await add_invoice(s, 2, ago(minutes=8), kind="full_access", method="cryptobot", cents=250)
        await add_invoice(
            s, 1, ago(minutes=7), kind="game_tries", stars=40, promo_code="SALE", status="paid"
        )
        await add_invoice(s, 2, ago(minutes=6), method="promo")
        gone = await add_invoice(s, 1, ago(minutes=5), stars=160, stars_charge_id="ch-gone")
        s.add(
            StarsPayment(
                charge_id="ch-gone",
                payload=f"inv-{gone.id}",
                currency="XTR",
                total_amount=160,
                status="refunded",
                invoice_id=gone.id,
            )
        )
        await add_invoice(s, 1, ago(minutes=4), stars=999, status="pending")
        await add_invoice(s, 2, ago(days=40), method="cryptobot", cents=300)
        await s.commit()


async def open_money(admin: Chatter, period: str = "Сегодня") -> None:
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    if period != "Сегодня":
        await admin.press(period)
    await admin.press("💰 Выручка")


async def pick(admin: Chatter, button: str, option: str) -> None:
    """Opens the choice a filter button leads to and takes one option of it."""
    await admin.press(button)
    await admin.press(option)


async def test_the_list_holds_the_payments_and_the_sums_leave_refunds_out(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_payments(sessionmaker)
    await open_money(admin)
    text = admin.text()
    assert "💰 Выручка 📅 Сегодня" in text
    assert "Всего ⭐ 120 💵 $2.50" in text  # 80 + 40 Stars; the refunded 160 is not in it
    assert "🎬 Видео ⭐ 80 💵 $0" in text and "🍀 Попытки ⭐ 40 💵 $0" in text
    assert "↩️ Возвращено Stars (не в выручке) ⭐ 160" in text
    assert "5 оплат 👥 2 плательщика" in text and line_count(admin) == 5
    # The money, what was bought, 👤 the name, 🕐 the time: spaces only, no id.
    assert "💵 ⭐ 80 Stars 🎬 ×1 👤 @payer 🕐 " in text
    assert "💵 $2.50 CryptoBot 💎 👤 Второй 🕐 " in text
    assert "💵 ⭐ 40 Stars 🏷 SALE 🍀 ×1 👤 @payer 🕐 " in text
    assert "💵 бесплатно промокод 🎬 ×1 👤 Второй 🕐 " in text  # a free payment, told apart
    assert "💵 ⭐ 160 Stars ↩️ возвращено 🎬 ×1 👤 @payer 🕐 " in text  # listed and marked
    assert "·" not in text and "(1)" not in text and "(2)" not in text
    assert "999" not in text  # a pending invoice is not a payment
    assert_short(admin)


async def test_the_tries_line_says_how_many_were_bought(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    """Packs of 1 and 10 count 11; a refunded pack, a free promo pack and a pending one do not."""
    await seed_payments(sessionmaker)
    async with sessionmaker() as s:
        await add_invoice(s, 2, ago(minutes=3), kind="game_tries", item=10, method="cryptobot")
        gone = await add_invoice(
            s, 2, ago(minutes=2), kind="game_tries", item=5, stars=200, stars_charge_id="ch-t"
        )
        s.add(
            StarsPayment(
                charge_id="ch-t",
                payload=f"inv-{gone.id}",
                currency="XTR",
                total_amount=200,
                status="refunded",
                invoice_id=gone.id,
            )
        )
        await add_invoice(s, 2, ago(minutes=2), kind="game_tries", item=5, method="promo")
        await add_invoice(s, 2, ago(minutes=1), kind="game_tries", item=5, status="pending")
        await s.commit()
    await open_money(admin)
    assert "🍀 Попытки ⭐ 40 💵 $0, куплено 11" in admin.text()
    await admin.press("📅 Период")
    await admin.press("Вчера")
    assert "🍀 Попытки ⭐ 0 💵 $0\n" in admin.text()  # nothing bought: no count


async def test_the_kind_choice_filters_the_list(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_payments(sessionmaker)
    await open_money(admin)
    assert admin.buttons() == [
        "🎛 Тип: Все",
        "📅 Период: Сегодня",
        "📄 Текстом",
        "💼 Касса и риски",
        "⬅️ Назад",
        "🏠 Админка",
    ]
    current = "Все"
    for tab, lines in (("🎬 Видео", 3), ("💎 Доступ", 1), ("🍀 Попытки", 1), ("Все", 5)):
        await admin.press("🎛 Тип")
        assert ticked(admin, current)  # the current one carries the tick
        await admin.press(tab)
        current = tab
        assert f"🎛 Тип: {tab}" in admin.buttons() and line_count(admin) == lines, tab
    await pick(admin, "🎛 Тип", "🎬 Видео")
    assert "3 оплаты 👥 2 плательщика" in admin.text()
    assert "Всего ⭐ 120 💵 $2.50" in admin.text()  # the sums above do not depend on the kind
    await admin.press("🎛 Тип")
    await admin.press("⬅️ Назад")  # out of the choice: the list as it was
    assert "🎛 Тип: 🎬 Видео" in admin.buttons() and line_count(admin) == 3


async def test_the_period_stays_and_the_old_payment_comes_with_all_time(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_payments(sessionmaker)
    await open_money(admin, "30 дней")
    assert "📅 Период: 30 дней" in admin.buttons() and line_count(admin) == 5
    await pick(admin, "🎛 Тип", "🎬 Видео")
    assert "📅 Период: 30 дней" in admin.buttons()
    await pick(admin, "📅 Период", "Всего")
    assert "Всего ⭐ 120 💵 $5.50" in admin.text() and "🎛 Тип: 🎬 Видео" in admin.buttons()
    assert line_count(admin) == 4  # the video kind: three of today and the old one
    await admin.press("⬅️ Назад")
    assert "✅ Всего" in admin.buttons() and "💰 Выручка ⭐ 120 💵 $5.50" in admin.buttons()


async def test_the_button_and_the_screen_show_the_same_sum(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_payments(sessionmaker)
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    assert "💰 Выручка ⭐ 120 💵 $2.50" in admin.buttons()  # today: the old $3 is not in
    await admin.press("Всего")
    assert "💰 Выручка ⭐ 120 💵 $5.50" in admin.buttons()
    await admin.press("💰 Выручка")
    assert "Всего ⭐ 120 💵 $5.50" in admin.text()


async def test_payments_come_eight_to_a_page(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as s:
        add_user(s, 1, "payer")
        for n in range(9):
            await add_invoice(s, 1, ago(minutes=n + 1), stars=10)
        await s.commit()
    await open_money(admin)
    assert line_count(admin) == 8 and "1 / 2" in admin.buttons()
    await admin.press("▶️")
    assert line_count(admin) == 1 and "9. " in admin.text() and "2 / 2" in admin.buttons()
    assert_short(admin)


async def test_no_payments_is_one_phrase(admin: Chatter) -> None:
    await open_money(admin)
    assert "0 оплат 👥 0 плательщиков" in admin.text()
    assert "👤 Пока никого за этот период" in admin.text() and "↩️" not in admin.text()


async def test_finance_keeps_the_period_and_returns_to_the_list(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_payments(sessionmaker)
    await open_money(admin, "7 дней")
    await admin.press("💼 Касса и риски")
    assert "Игры $0.52" in admin.text() and "7 дней  Заявок 0" in admin.text()
    assert "Возвраты за всё время 160 ★" in admin.text()
    assert_short(admin)
    await admin.press("⬅️ Назад")
    assert "💰 Выручка 📅 7 дней" in admin.text()
