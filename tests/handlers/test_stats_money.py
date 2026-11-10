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


async def test_the_list_holds_the_payments_and_the_sums_leave_refunds_out(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_payments(sessionmaker)
    await open_money(admin)
    text = admin.text()
    assert "Всего: ⭐ 120 · $2.50" in text  # 80 + 40 Stars; the refunded 160 is not in it
    assert "🎬 Видео: ⭐ 80 · $0" in text and "🍀 Попытки: ⭐ 40 · $0" in text
    assert "↩️ Возвращено Stars (не в выручке): ⭐ 160" in text
    assert "5 оплат · 2 плательщика" in text and line_count(admin) == 5
    assert "@payer (1) · " in text and "🎬 Видео ×1 · ⭐ 80 · Stars" in text
    assert "Второй (2) · " in text and "💎 Полный доступ · $2.50 · CryptoBot" in text
    assert "🍀 Попытки ×1 · ⭐ 40 · Stars · код SALE" in text
    assert "бесплатно · промокод" in text  # a free payment, told apart
    assert "⭐ 160 · Stars · ↩️ возвращено" in text  # listed and marked
    assert "999" not in text  # a pending invoice is not a payment
    assert_short(admin)


async def test_the_goods_tabs_filter_the_list(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_payments(sessionmaker)
    await open_money(admin)
    for tab, lines in (("🎬 Видео", 3), ("💎 Доступ", 1), ("🍀 Попытки", 1), ("Все", 5)):
        await admin.press(tab)
        assert ticked(admin, tab) and line_count(admin) == lines, tab
    await admin.press("🎬 Видео")
    assert "3 оплаты · 2 плательщика" in admin.text()
    assert "Всего: ⭐ 120 · $2.50" in admin.text()  # the sums above do not depend on the tab


async def test_the_period_stays_and_the_old_payment_comes_with_all_time(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_payments(sessionmaker)
    await open_money(admin, "30 дней")
    assert "✅ 30 дней" in admin.buttons() and line_count(admin) == 5
    await admin.press("🎬 Видео")
    assert "✅ 30 дней" in admin.buttons()
    await admin.press("Всего")
    assert "Всего: ⭐ 120 · $5.50" in admin.text() and ticked(admin, "🎬 Видео")
    assert line_count(admin) == 4  # the video tab: three of today and the old one
    await admin.press("⬅️ Назад")
    assert "✅ Всего" in admin.buttons() and "💰 Выручка · ⭐ 120 · $5.50" in admin.buttons()


async def test_the_button_and_the_screen_show_the_same_sum(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_payments(sessionmaker)
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    assert "💰 Выручка · ⭐ 120 · $2.50" in admin.buttons()  # today: the old $3 is not in
    await admin.press("Всего")
    assert "💰 Выручка · ⭐ 120 · $5.50" in admin.buttons()
    await admin.press("💰 Выручка")
    assert "Всего: ⭐ 120 · $5.50" in admin.text()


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
    assert "0 оплат · 0 плательщиков" in admin.text() and "Пока никого." in admin.text()
    assert "↩️" not in admin.text()
